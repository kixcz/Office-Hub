<?php

namespace App\Services\Compliance;

use Illuminate\Support\Str;
use ZipArchive;

class RequirementSubmissionDocxService
{
    /**
     * Built-in exportable column definitions with human-readable labels and relative weights.
     *
     * @var array<string, array{label: string, weight: int, align: string}>
     */
    public const COLUMN_CATALOG = [
        'row_number' => ['label' => 'No.', 'weight' => 6, 'align' => 'center'],
        'submission_rank' => ['label' => 'On-Time Rank', 'weight' => 11, 'align' => 'center'],
        'faculty_name' => ['label' => 'Faculty Name', 'weight' => 30, 'align' => 'left'],
        'faculty_id' => ['label' => 'Employee ID', 'weight' => 14, 'align' => 'center'],
        'program_code' => ['label' => 'Program', 'weight' => 12, 'align' => 'center'],
        'course_code' => ['label' => 'Course', 'weight' => 14, 'align' => 'left'],
        'assigned_sections' => ['label' => 'Section(s)', 'weight' => 14, 'align' => 'left'],
        'iso_document_code' => ['label' => 'ISO Doc Code', 'weight' => 15, 'align' => 'center'],
        'academic_rank' => ['label' => 'Academic Rank', 'weight' => 18, 'align' => 'left'],
        'submitted_at' => ['label' => 'Date of Submission', 'weight' => 22, 'align' => 'center'],
        'delivery_mode' => ['label' => 'Submission Mode', 'weight' => 16, 'align' => 'center'],
        'status' => ['label' => 'Submission Status', 'weight' => 18, 'align' => 'center'],
        'days_early_late' => ['label' => 'Timeliness', 'weight' => 16, 'align' => 'center'],
        'reviewer_status' => ['label' => 'Verification', 'weight' => 14, 'align' => 'center'],
        'files_count' => ['label' => 'Files', 'weight' => 8, 'align' => 'center'],
        'reviewer_name' => ['label' => 'Reviewer', 'weight' => 18, 'align' => 'left'],
        'remarks' => ['label' => 'Remarks', 'weight' => 32, 'align' => 'left'],
        'signature' => ['label' => 'Signature', 'weight' => 20, 'align' => 'center'],
    ];

    /**
     * Default columns requested by the institution.
     *
     * @var array<int, string>
     */
    public const DEFAULT_COLUMNS = [
        'faculty_name',
        'submitted_at',
        'remarks',
    ];

    /**
     * Build a formal OOXML .docx binary string for a requirement's submission log.
     *
     * @param  array<string, mixed>  $payload
     * @param  array<string, mixed>  $options
     */
    public function generate(array $payload, array $options = []): string
    {
        $columns = $this->resolveColumns(
            $options['columns'] ?? self::DEFAULT_COLUMNS,
            $options['custom_columns'] ?? []
        );

        $paperSize = strtolower((string) ($options['paper_size'] ?? 'a4'));
        $orientation = strtolower((string) ($options['orientation'] ?? 'portrait'));
        $includeSummary = (bool) ($options['include_summary'] ?? true);
        $includeSignatories = (bool) ($options['include_signatories'] ?? true);
        $documentTitle = trim((string) ($options['document_title'] ?? 'FACULTY REQUIREMENT SUBMISSION LOG')) ?: 'FACULTY REQUIREMENT SUBMISSION LOG';

        [$pageWidthTwips, $pageHeightTwips] = $this->resolvePageDimensions($paperSize, $orientation);
        $marginTwips = 900; // 0.625 in (~15.8mm) formal margin
        $contentWidthTwips = $pageWidthTwips - ($marginTwips * 2);

        // Resolve optional official logos on disk for embedding
        $institutionLogo = $this->resolveLocalLogoFile($payload['institution']['logo_url'] ?? null, '/DSSC.jpg');
        $collegeLogo = $this->resolveLocalLogoFile($payload['college']['logo_url'] ?? null, '/CIDS_Logo.png');

        $mediaEntries = [];
        $docRels = [
            ['id' => 'rId1', 'type' => 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles', 'target' => 'styles.xml'],
            ['id' => 'rId2', 'type' => 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer', 'target' => 'footer1.xml'],
        ];

        $instLogoRelId = null;
        $collegeLogoRelId = null;
        $nextRelNum = 3;

        if ($institutionLogo) {
            $instLogoRelId = 'rId'.$nextRelNum++;
            $ext = $institutionLogo['ext'];
            $target = "media/logo_institution.{$ext}";
            $mediaEntries[$target] = $institutionLogo['bytes'];
            $docRels[] = [
                'id' => $instLogoRelId,
                'type' => 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
                'target' => $target,
            ];
        }

        if ($collegeLogo) {
            $collegeLogoRelId = 'rId'.$nextRelNum++;
            $ext = $collegeLogo['ext'];
            $target = "media/logo_college.{$ext}";
            $mediaEntries[$target] = $collegeLogo['bytes'];
            $docRels[] = [
                'id' => $collegeLogoRelId,
                'type' => 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image',
                'target' => $target,
            ];
        }

        $documentXml = $this->buildDocumentXml(
            payload: $payload,
            columns: $columns,
            documentTitle: $documentTitle,
            pageWidthTwips: $pageWidthTwips,
            pageHeightTwips: $pageHeightTwips,
            marginTwips: $marginTwips,
            contentWidthTwips: $contentWidthTwips,
            orientation: $orientation,
            includeSummary: $includeSummary,
            includeSignatories: $includeSignatories,
            signatories: [
                'prepared_by' => trim((string) ($options['prepared_by'] ?? ($payload['prepared_by'] ?? 'College Administrator'))),
                'prepared_by_title' => trim((string) ($options['prepared_by_title'] ?? 'Prepared by')),
                'noted_by' => trim((string) ($options['noted_by'] ?? ($payload['requirement']['reviewer_name'] ?? 'Program Head / Coordinator'))),
                'noted_by_title' => trim((string) ($options['noted_by_title'] ?? 'Noted by')),
                'approved_by' => trim((string) ($options['approved_by'] ?? ($payload['college']['dean_name'] ?? 'College Dean'))),
                'approved_by_title' => trim((string) ($options['approved_by_title'] ?? 'Approved by')),
            ],
            instLogoRelId: $instLogoRelId,
            collegeLogoRelId: $collegeLogoRelId,
            cellOverrides: is_array($options['cell_overrides'] ?? null) ? $options['cell_overrides'] : []
        );

        $tempFile = tempnam(sys_get_temp_dir(), 'ascend_req_docx_');
        if ($tempFile === false) {
            throw new \RuntimeException('Unable to allocate temporary file for DOCX generation.');
        }

        $zip = new ZipArchive;
        if ($zip->open($tempFile, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) {
            @unlink($tempFile);
            throw new \RuntimeException('Unable to create DOCX archive.');
        }

        $zip->addFromString('[Content_Types].xml', $this->buildContentTypesXml($mediaEntries));
        $zip->addFromString('_rels/.rels', $this->buildRootRelsXml());
        $zip->addFromString('word/_rels/document.xml.rels', $this->buildDocumentRelsXml($docRels));
        $zip->addFromString('word/styles.xml', $this->buildStylesXml());
        $zip->addFromString('word/footer1.xml', $this->buildFooterXml($payload, $documentTitle));
        $zip->addFromString('word/document.xml', $documentXml);

        foreach ($mediaEntries as $mediaPath => $bytes) {
            $zip->addFromString('word/'.$mediaPath, $bytes);
        }

        $zip->close();

        $binary = file_get_contents($tempFile);
        @unlink($tempFile);

        if ($binary === false) {
            throw new \RuntimeException('Failed to read generated DOCX output.');
        }

        return $binary;
    }

    /**
     * Resolve ordered columns including built-in keys and user-defined custom columns.
     *
     * @param  array<int, string>  $selectedKeys
     * @param  array<int, string>  $customColumns
     * @return array<int, array{key: string, label: string, weight: int, align: string, custom: bool}>
     */
    protected function resolveColumns(array $selectedKeys, array $customColumns): array
    {
        $resolved = [];
        $seen = [];

        foreach ($selectedKeys as $rawKey) {
            $key = trim((string) $rawKey);
            if ($key === '') {
                continue;
            }

            if (str_starts_with($key, 'custom:')) {
                $label = trim(substr($key, 7));
                if ($label !== '' && ! isset($seen['custom:'.strtolower($label)])) {
                    $seen['custom:'.strtolower($label)] = true;
                    $resolved[] = [
                        'key' => $key,
                        'label' => $label,
                        'weight' => 20,
                        'align' => 'left',
                        'custom' => true,
                    ];
                }

                continue;
            }

            if (isset(self::COLUMN_CATALOG[$key]) && ! isset($seen[$key])) {
                $seen[$key] = true;
                $meta = self::COLUMN_CATALOG[$key];
                $resolved[] = [
                    'key' => $key,
                    'label' => $meta['label'],
                    'weight' => $meta['weight'],
                    'align' => $meta['align'],
                    'custom' => false,
                ];
            }
        }

        foreach ($customColumns as $customLabel) {
            $label = trim((string) $customLabel);
            if ($label !== '' && ! isset($seen['custom:'.strtolower($label)])) {
                $seen['custom:'.strtolower($label)] = true;
                $resolved[] = [
                    'key' => 'custom:'.$label,
                    'label' => $label,
                    'weight' => 20,
                    'align' => 'left',
                    'custom' => true,
                ];
            }
        }

        if ($resolved === []) {
            foreach (self::DEFAULT_COLUMNS as $defaultKey) {
                $meta = self::COLUMN_CATALOG[$defaultKey];
                $resolved[] = [
                    'key' => $defaultKey,
                    'label' => $meta['label'],
                    'weight' => $meta['weight'],
                    'align' => $meta['align'],
                    'custom' => false,
                ];
            }
        }

        return $resolved;
    }

    /**
     * Resolve OOXML page dimensions in twips (1 inch = 1440 twips).
     *
     * @return array{0: int, 1: int}
     */
    protected function resolvePageDimensions(string $paperSize, string $orientation): array
    {
        [$w, $h] = match ($paperSize) {
            'letter' => [12240, 15840], // 8.5 x 11 in
            'legal' => [12240, 20160],  // 8.5 x 14 in
            default => [11906, 16838],  // A4: 210 x 297 mm
        };

        return $orientation === 'landscape' ? [$h, $w] : [$w, $h];
    }

    /**
     * Resolve a local image file from a public URL for embedding into DOCX.
     *
     * @return array{bytes: string, ext: string}|null
     */
    protected function resolveLocalLogoFile(?string $logoUrl, string $fallbackRelative): ?array
    {
        $candidates = [];
        if ($logoUrl && ! str_starts_with($logoUrl, 'http://') && ! str_starts_with($logoUrl, 'https://')) {
            $candidates[] = public_path(ltrim($logoUrl, '/'));
        }
        $candidates[] = public_path(ltrim($fallbackRelative, '/'));

        foreach ($candidates as $path) {
            if (is_file($path) && is_readable($path)) {
                $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
                if (in_array($ext, ['png', 'jpg', 'jpeg'], true)) {
                    $bytes = @file_get_contents($path);
                    if ($bytes !== false && strlen($bytes) > 0) {
                        return [
                            'bytes' => $bytes,
                            'ext' => $ext === 'jpeg' ? 'jpg' : $ext,
                        ];
                    }
                }
            }
        }

        return null;
    }

    /**
     * Build the primary word/document.xml content.
     *
     * @param  array<string, mixed>  $payload
     * @param  array<int, array{key: string, label: string, weight: int, align: string, custom: bool}>  $columns
     * @param  array<string, string>  $signatories
     */
    protected function buildDocumentXml(
        array $payload,
        array $columns,
        string $documentTitle,
        int $pageWidthTwips,
        int $pageHeightTwips,
        int $marginTwips,
        int $contentWidthTwips,
        string $orientation,
        bool $includeSummary,
        bool $includeSignatories,
        array $signatories,
        ?string $instLogoRelId,
        ?string $collegeLogoRelId,
        array $cellOverrides = []
    ): string {
        $institutionName = strtoupper((string) ($payload['institution']['name'] ?? 'DAVAO DEL SUR STATE COLLEGE'));
        $institutionAddress = (string) ($payload['institution']['address'] ?? 'Brgy. Matti, Digos City, Davao del Sur');
        $collegeName = strtoupper((string) ($payload['college']['name'] ?? 'COLLEGE OF INFORMATION AND DIGITAL SCIENCES'));
        $req = $payload['requirement'] ?? [];
        $kpis = $payload['kpis'] ?? [];
        $rows = $payload['rows'] ?? [];
        $generatedAt = (string) ($payload['generated_at'] ?? now()->format('F d, Y h:i A'));

        $body = '';

        // 1. Official Formal Letterhead (3-column borderless table with Institution & College Seals)
        $logoColW = 1350;
        $centerColW = $contentWidthTwips - ($logoColW * 2);

        $leftLogoCell = $instLogoRelId
            ? $this->buildImageParagraph($instLogoRelId, 1, 'Institution Seal', 685800, 685800, 'left')
            : '<w:p/>';
        $rightLogoCell = $collegeLogoRelId
            ? $this->buildImageParagraph($collegeLogoRelId, 2, 'College Seal', 685800, 685800, 'right')
            : '<w:p/>';

        $centerLetterhead = ''
            .$this->p('REPUBLIC OF THE PHILIPPINES', ['align' => 'center', 'size' => 17, 'color' => '475569', 'after' => 20])
            .$this->p($institutionName, ['align' => 'center', 'bold' => true, 'size' => 25, 'color' => '0B3A67', 'after' => 20])
            .$this->p($collegeName, ['align' => 'center', 'bold' => true, 'size' => 19, 'color' => '1E293B', 'after' => 20])
            .$this->p($institutionAddress, ['align' => 'center', 'size' => 16, 'color' => '64748B', 'after' => 0]);

        $body .= '<w:tbl>'
            .'<w:tblPr>'
            .'<w:tblW w:w="'.$contentWidthTwips.'" w:type="dxa"/>'
            .'<w:tblBorders>'
            .'<w:top w:val="none"/><w:left w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>'
            .'<w:bottom w:val="double" w:sz="8" w:space="0" w:color="0B3A67"/>'
            .'</w:tblBorders>'
            .'<w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:bottom w:w="120" w:type="dxa"/><w:left w:w="40" w:type="dxa"/><w:right w:w="40" w:type="dxa"/></w:tblCellMar>'
            .'</w:tblPr>'
            .'<w:tblGrid><w:gridCol w:w="'.$logoColW.'"/><w:gridCol w:w="'.$centerColW.'"/><w:gridCol w:w="'.$logoColW.'"/></w:tblGrid>'
            .'<w:tr>'
            .'<w:tc><w:tcPr><w:tcW w:w="'.$logoColW.'" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>'.$leftLogoCell.'</w:tc>'
            .'<w:tc><w:tcPr><w:tcW w:w="'.$centerColW.'" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>'.$centerLetterhead.'</w:tc>'
            .'<w:tc><w:tcPr><w:tcW w:w="'.$logoColW.'" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>'.$rightLogoCell.'</w:tc>'
            .'</w:tr>'
            .'</w:tbl>';

        // 2. Document Title Banner
        $body .= $this->p($documentTitle, ['align' => 'center', 'bold' => true, 'size' => 24, 'color' => '0F172A', 'before' => 180, 'after' => 30]);
        $subtitleText = trim((string) ($req['title'] ?? 'Requirement Folder'))
            .'  |  '.trim((string) ($req['academic_year'] ?? ''))
            .' • '.trim((string) ($req['semester'] ?? ''));
        $body .= $this->p($subtitleText, ['align' => 'center', 'bold' => true, 'size' => 19, 'color' => '7B1113', 'after' => 140]);

        // 3. Formal Requirement Metadata Box (2-column shaded grid)
        $metaHalf = (int) floor($contentWidthTwips / 2);
        $metaRows = [
            [
                ['Requirement Folder:', (string) ($req['title'] ?? '—')],
                ['Academic Period:', trim((string) ($req['academic_year'] ?? '').' · '.(string) ($req['semester'] ?? ''))],
            ],
            [
                ['Category:', (string) ($req['category'] ?? 'Academic Requirement')],
                ['Submission Deadline:', (string) ($req['due_date'] ?? '—')],
            ],
            [
                ['Document Type:', (string) ($req['document_type'] ?? 'General')],
                ['Date Generated:', $generatedAt],
            ],
        ];

        $body .= '<w:tbl>'
            .'<w:tblPr>'
            .'<w:tblW w:w="'.$contentWidthTwips.'" w:type="dxa"/>'
            .'<w:tblBorders>'
            .'<w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
            .'<w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
            .'<w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
            .'<w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
            .'<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
            .'<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
            .'</w:tblBorders>'
            .'<w:tblCellMar><w:top w:w="70" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:left w:w="110" w:type="dxa"/><w:right w:w="110" w:type="dxa"/></w:tblCellMar>'
            .'</w:tblPr>'
            .'<w:tblGrid><w:gridCol w:w="'.$metaHalf.'"/><w:gridCol w:w="'.($contentWidthTwips - $metaHalf).'"/></w:tblGrid>';

        foreach ($metaRows as $pair) {
            $body .= '<w:tr><w:trPr><w:cantSplit/></w:trPr>';
            foreach ($pair as $idx => [$label, $val]) {
                $cellW = $idx === 0 ? $metaHalf : ($contentWidthTwips - $metaHalf);
                $body .= '<w:tc><w:tcPr><w:tcW w:w="'.$cellW.'" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="F8FAFC"/></w:tcPr>'
                    .'<w:p><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>'
                    .'<w:r><w:rPr><w:b/><w:color w:val="475569"/><w:sz w:val="17"/><w:szCs w:val="17"/></w:rPr><w:t xml:space="preserve">'.$this->xml($label.' ').'</w:t></w:r>'
                    .'<w:r><w:rPr><w:b/><w:color w:val="0F172A"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t>'.$this->xml($val).'</w:t></w:r>'
                    .'</w:p></w:tc>';
            }
            $body .= '</w:tr>';
        }
        $body .= '</w:tbl>';

        // 4. Optional Compliance Summary Strip
        if ($includeSummary) {
            $summaryItems = [
                ['ASSIGNED', (string) ($kpis['assigned'] ?? count($rows)), '0F172A'],
                ['ON TIME', (string) ($kpis['on_time'] ?? 0), '047857'],
                ['LATE', (string) ($kpis['late'] ?? 0), 'B45309'],
                ['PENDING', (string) ($kpis['pending'] ?? 0), '475569'],
                ['OVERDUE', (string) ($kpis['overdue'] ?? 0), 'BE123C'],
                ['COMPLIANCE', ((string) ($kpis['compliance_rate'] ?? 0)).'%', '0B3A67'],
            ];
            $kpiColW = (int) floor($contentWidthTwips / count($summaryItems));

            $body .= $this->p('', ['after' => 80]);
            $body .= '<w:tbl>'
                .'<w:tblPr>'
                .'<w:tblW w:w="'.$contentWidthTwips.'" w:type="dxa"/>'
                .'<w:tblBorders>'
                .'<w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
                .'<w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
                .'<w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
                .'<w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
                .'<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>'
                .'<w:insideH w:val="none"/>'
                .'</w:tblBorders>'
                .'<w:tblCellMar><w:top w:w="65" w:type="dxa"/><w:bottom w:w="65" w:type="dxa"/><w:left w:w="60" w:type="dxa"/><w:right w:w="60" w:type="dxa"/></w:tblCellMar>'
                .'</w:tblPr><w:tblGrid>';
            foreach ($summaryItems as $_) {
                $body .= '<w:gridCol w:w="'.$kpiColW.'"/>';
            }
            $body .= '</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>';
            foreach ($summaryItems as [$label, $val, $hex]) {
                $body .= '<w:tc><w:tcPr><w:tcW w:w="'.$kpiColW.'" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="FFFFFF"/></w:tcPr>'
                    .$this->p($label, ['align' => 'center', 'bold' => true, 'size' => 14, 'color' => '64748B', 'after' => 20])
                    .$this->p($val, ['align' => 'center', 'bold' => true, 'size' => 21, 'color' => $hex, 'after' => 0])
                    .'</w:tc>';
            }
            $body .= '</w:tr></w:tbl>';
        }

        // 5. Minimalist Institutional Submissions Table (Customizable Columns, matching PDF template)
        $body .= $this->p('FACULTY SUBMISSION ROSTER', ['bold' => true, 'size' => 18, 'color' => '111827', 'before' => 180, 'after' => 80]);

        $totalWeight = max(1, array_sum(array_column($columns, 'weight')));
        $colWidths = [];
        $allocated = 0;
        foreach ($columns as $idx => $col) {
            if ($idx === count($columns) - 1) {
                $colWidths[] = max(600, $contentWidthTwips - $allocated);
            } else {
                $w = (int) round(($col['weight'] / $totalWeight) * $contentWidthTwips);
                $colWidths[] = max(600, $w);
                $allocated += $colWidths[$idx];
            }
        }

        $body .= '<w:tbl>'
            .'<w:tblPr>'
            .'<w:tblW w:w="'.$contentWidthTwips.'" w:type="dxa"/>'
            .'<w:tblBorders>'
            .'<w:top w:val="single" w:sz="10" w:space="0" w:color="111827"/>'
            .'<w:bottom w:val="single" w:sz="6" w:space="0" w:color="9CA3AF"/>'
            .'<w:left w:val="none"/>'
            .'<w:right w:val="none"/>'
            .'<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E5E7EB"/>'
            .'<w:insideV w:val="none"/>'
            .'</w:tblBorders>'
            .'<w:tblCellMar><w:top w:w="85" w:type="dxa"/><w:bottom w:w="85" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar>'
            .'</w:tblPr><w:tblGrid>';
        foreach ($colWidths as $w) {
            $body .= '<w:gridCol w:w="'.$w.'"/>';
        }
        $body .= '</w:tblGrid>';

        // Repeating Table Header Row (Light Neutral Gray #F3F4F6 with Dark Charcoal #111827 text)
        $body .= '<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>';
        foreach ($columns as $idx => $col) {
            $body .= '<w:tc><w:tcPr><w:tcW w:w="'.$colWidths[$idx].'" w:type="dxa"/><w:tcBorders><w:bottom w:val="single" w:sz="6" w:space="0" w:color="374151"/></w:tcBorders><w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/><w:vAlign w:val="center"/></w:tcPr>'
                .$this->p(strtoupper($col['label']), ['align' => $col['align'], 'bold' => true, 'size' => 16, 'color' => '111827', 'after' => 0])
                .'</w:tc>';
        }
        $body .= '</w:tr>';

        // Data Rows
        if (empty($rows)) {
            $body .= '<w:tr><w:trPr><w:cantSplit/></w:trPr>'
                .'<w:tc><w:tcPr><w:gridSpan w:val="'.count($columns).'"/><w:tcW w:w="'.$contentWidthTwips.'" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="F9FAFB"/></w:tcPr>'
                .$this->p('No faculty submission records match the selected filters.', ['align' => 'center', 'italic' => true, 'size' => 18, 'color' => '6B7280', 'before' => 80, 'after' => 80])
                .'</w:tc></w:tr>';
        } else {
            foreach ($rows as $rowIdx => $row) {
                $fill = ($rowIdx % 2 === 1) ? 'F9FAFB' : 'FFFFFF';
                $body .= '<w:tr><w:trPr><w:cantSplit/></w:trPr>';
                foreach ($columns as $colIdx => $col) {
                    $cellText = $this->resolveCellValue($row, $col, $rowIdx + 1, $cellOverrides);
                    $isBold = $col['key'] === 'faculty_name';
                    $body .= '<w:tc><w:tcPr><w:tcW w:w="'.$colWidths[$colIdx].'" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="'.$fill.'"/><w:vAlign w:val="center"/></w:tcPr>'
                        .$this->p($cellText, ['align' => $col['align'], 'bold' => $isBold, 'size' => 18, 'color' => '1F2937', 'after' => 0])
                        .'</w:tc>';
                }
                $body .= '</w:tr>';
            }
        }
        $body .= '</w:tbl>';

        // 6. Formal Signatory Block
        if ($includeSignatories) {
            $body .= $this->p('', ['before' => 260, 'after' => 40]);
            $sigColW = (int) floor($contentWidthTwips / 3);
            $sigBlocks = [
                ['heading' => 'Prepared by:', 'name' => $signatories['prepared_by'], 'title' => $signatories['prepared_by_title']],
                ['heading' => 'Noted by:', 'name' => $signatories['noted_by'], 'title' => $signatories['noted_by_title']],
                ['heading' => 'Approved by:', 'name' => $signatories['approved_by'], 'title' => $signatories['approved_by_title']],
            ];

            $body .= '<w:tbl>'
                .'<w:tblPr>'
                .'<w:tblW w:w="'.$contentWidthTwips.'" w:type="dxa"/>'
                .'<w:tblBorders><w:top w:val="none"/><w:bottom w:val="none"/><w:left w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders>'
                .'<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tblCellMar>'
                .'</w:tblPr>'
                .'<w:tblGrid><w:gridCol w:w="'.$sigColW.'"/><w:gridCol w:w="'.$sigColW.'"/><w:gridCol w:w="'.($contentWidthTwips - ($sigColW * 2)).'"/></w:tblGrid>'
                .'<w:tr><w:trPr><w:cantSplit/></w:trPr>';

            foreach ($sigBlocks as $idx => $sig) {
                $w = $idx === 2 ? ($contentWidthTwips - ($sigColW * 2)) : $sigColW;
                $body .= '<w:tc><w:tcPr><w:tcW w:w="'.$w.'" w:type="dxa"/></w:tcPr>'
                    .$this->p($sig['heading'], ['size' => 17, 'color' => '475569', 'after' => 360])
                    .$this->p('______________________________', ['align' => 'center', 'size' => 17, 'color' => '94A3B8', 'after' => 30])
                    .$this->p(strtoupper($sig['name']), ['align' => 'center', 'bold' => true, 'size' => 18, 'color' => '0F172A', 'after' => 20])
                    .$this->p($sig['title'], ['align' => 'center', 'size' => 16, 'color' => '475569', 'after' => 0])
                    .'</w:tc>';
            }

            $body .= '</w:tr></w:tbl>';
        }

        $orientAttr = $orientation === 'landscape' ? ' w:orient="landscape"' : '';
        $sectPr = '<w:sectPr>'
            .'<w:footerReference w:type="default" r:id="rId2"/>'
            .'<w:pgSz w:w="'.$pageWidthTwips.'" w:h="'.$pageHeightTwips.'"'.$orientAttr.'/>'
            .'<w:pgMar w:top="'.$marginTwips.'" w:right="'.$marginTwips.'" w:bottom="'.$marginTwips.'" w:left="'.$marginTwips.'" w:header="450" w:footer="450" w:gutter="0"/>'
            .'</w:sectPr>';

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
            .' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
            .' xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"'
            .' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
            .' xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
            .'<w:body>'.$body.$sectPr.'</w:body>'
            .'</w:document>';
    }

    /**
     * Resolve display text for a single table cell (honoring optional inline preview edits).
     *
     * @param  array<string, mixed>  $row
     * @param  array{key: string, label: string, weight: int, align: string, custom: bool}  $col
     * @param  array<string, string>  $cellOverrides
     */
    protected function resolveCellValue(array $row, array $col, int $rowNumber, array $cellOverrides = []): string
    {
        $rowId = $row['id'] ?? null;
        if ($rowId !== null) {
            $overrideKey = "{$rowId}:{$col['key']}";
            if (array_key_exists($overrideKey, $cellOverrides)) {
                return $cellOverrides[$overrideKey];
            }
        }

        if ($col['custom'] || $col['key'] === 'signature') {
            return '';
        }

        return match ($col['key']) {
            'row_number' => (string) $rowNumber,
            'submission_rank' => ! empty($row['submission_rank']) ? '#'.$row['submission_rank'] : '—',
            'faculty_name' => (string) ($row['faculty_name'] ?? '—'),
            'faculty_id' => (string) ($row['faculty_id_code'] ?? '—'),
            'program_code' => (string) ($row['program_code'] ?? '—'),
            'course_code' => (string) ($row['course_code'] ?? '—'),
            'assigned_sections' => (string) ($row['assigned_sections'] ?? '—'),
            'iso_document_code' => (string) ($row['iso_document_code'] ?? '—'),
            'academic_rank' => (string) ($row['academic_rank'] ?? '—'),
            'submitted_at' => (string) ($row['submitted_at'] ?? '—'),
            'delivery_mode' => (string) ($row['delivery_mode'] ?? '—'),
            'status' => (string) ($row['status'] ?? 'Pending'),
            'days_early_late' => (string) ($row['days_early_late'] ?? '—'),
            'reviewer_status' => (string) ($row['reviewer_status'] ?? '—'),
            'files_count' => (string) ($row['files_count'] ?? 0),
            'reviewer_name' => (string) ($row['reviewer_name'] ?? '—'),
            'remarks' => (string) (($row['remarks'] ?? '') !== '—' ? ($row['remarks'] ?? '') : ''),
            default => (string) ($row[$col['key']] ?? ''),
        };
    }

    /**
     * Build a styled WordprocessingML paragraph.
     *
     * @param  array{align?: string, bold?: bool, italic?: bool, size?: int, color?: string, before?: int, after?: int}  $style
     */
    protected function p(string $text, array $style = []): string
    {
        $align = $style['align'] ?? 'left';
        $before = $style['before'] ?? 0;
        $after = $style['after'] ?? 0;
        $size = $style['size'] ?? 18;
        $color = $style['color'] ?? '0F172A';

        $pPr = '<w:pPr>'
            .'<w:jc w:val="'.$align.'"/>'
            .'<w:spacing w:before="'.$before.'" w:after="'.$after.'" w:line="240" w:lineRule="auto"/>'
            .'</w:pPr>';

        $rPr = '<w:rPr>'
            .'<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>'
            .(! empty($style['bold']) ? '<w:b/>' : '')
            .(! empty($style['italic']) ? '<w:i/>' : '')
            .'<w:color w:val="'.$color.'"/>'
            .'<w:sz w:val="'.$size.'"/><w:szCs w:val="'.$size.'"/>'
            .'</w:rPr>';

        if ($text === '') {
            return '<w:p>'.$pPr.'</w:p>';
        }

        return '<w:p>'.$pPr.'<w:r>'.$rPr.'<w:t xml:space="preserve">'.$this->xml($text).'</w:t></w:r></w:p>';
    }

    /**
     * Build an inline DrawingML image paragraph.
     */
    protected function buildImageParagraph(string $relId, int $docPrId, string $name, int $cx, int $cy, string $align = 'center'): string
    {
        return '<w:p>'
            .'<w:pPr><w:jc w:val="'.$align.'"/><w:spacing w:before="0" w:after="0"/></w:pPr>'
            .'<w:r><w:drawing>'
            .'<wp:inline distT="0" distB="0" distL="0" distR="0">'
            .'<wp:extent cx="'.$cx.'" cy="'.$cy.'"/>'
            .'<wp:docPr id="'.$docPrId.'" name="'.$this->xml($name).'"/>'
            .'<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>'
            .'<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">'
            .'<pic:pic>'
            .'<pic:nvPicPr><pic:cNvPr id="0" name="'.$this->xml($name).'"/><pic:cNvPicPr/></pic:nvPicPr>'
            .'<pic:blipFill><a:blip r:embed="'.$relId.'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
            .'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'.$cx.'" cy="'.$cy.'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'
            .'</pic:pic>'
            .'</a:graphicData></a:graphic>'
            .'</wp:inline>'
            .'</w:drawing></w:r>'
            .'</w:p>';
    }

    /**
     * Build running footer XML with requirement title and automatic Word page numbers.
     *
     * @param  array<string, mixed>  $payload
     */
    protected function buildFooterXml(array $payload, string $documentTitle): string
    {
        $reqTitle = (string) ($payload['requirement']['title'] ?? 'Requirement');
        $generatedAt = (string) ($payload['generated_at'] ?? now()->format('M d, Y h:i A'));
        $leftText = "{$documentTitle} — {$reqTitle}  |  Generated: {$generatedAt}   ·   Page ";

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            .'<w:p>'
            .'<w:pPr><w:jc w:val="center"/><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="CBD5E1"/></w:pBdr></w:pPr>'
            .'<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="64748B"/><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve">'.$this->xml($leftText).'</w:t></w:r>'
            .'<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="64748B"/><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>'
            .'<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="64748B"/><w:sz w:val="15"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>'
            .'<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="64748B"/><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>'
            .'<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="64748B"/><w:sz w:val="15"/></w:rPr><w:t xml:space="preserve"> of </w:t></w:r>'
            .'<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="64748B"/><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>'
            .'<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="64748B"/><w:sz w:val="15"/></w:rPr><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r>'
            .'<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="64748B"/><w:sz w:val="15"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>'
            .'</w:p>'
            .'</w:ftr>';
    }

    /**
     * Build [Content_Types].xml.
     *
     * @param  array<string, string>  $mediaEntries
     */
    protected function buildContentTypesXml(array $mediaEntries): string
    {
        $hasPng = false;
        $hasJpg = false;
        foreach (array_keys($mediaEntries) as $path) {
            if (str_ends_with($path, '.png')) {
                $hasPng = true;
            } elseif (str_ends_with($path, '.jpg')) {
                $hasJpg = true;
            }
        }

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            .'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            .'<Default Extension="xml" ContentType="application/xml"/>'
            .($hasPng ? '<Default Extension="png" ContentType="image/png"/>' : '')
            .($hasJpg ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : '')
            .'<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
            .'<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>'
            .'<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>'
            .'</Types>';
    }

    protected function buildRootRelsXml(): string
    {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            .'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
            .'</Relationships>';
    }

    /**
     * @param  array<int, array{id: string, type: string, target: string}>  $rels
     */
    protected function buildDocumentRelsXml(array $rels): string
    {
        $items = '';
        foreach ($rels as $rel) {
            $items .= '<Relationship Id="'.$rel['id'].'" Type="'.$rel['type'].'" Target="'.$rel['target'].'"/>';
        }

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            .$items
            .'</Relationships>';
    }

    protected function buildStylesXml(): string
    {
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            .'<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            .'<w:docDefaults>'
            .'<w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:rPrDefault>'
            .'<w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault>'
            .'</w:docDefaults>'
            .'<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'
            .'</w:styles>';
    }

    /**
     * Escape XML entities safely and strip invalid XML control characters.
     */
    protected function xml(string $value): string
    {
        $clean = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $value) ?? '';

        return htmlspecialchars($clean, ENT_XML1 | ENT_QUOTES, 'UTF-8');
    }

    /**
     * Build a clean downloadable filename for a requirement submission log.
     */
    public function buildFilename(string $requirementTitle, string $extension): string
    {
        $slug = Str::slug($requirementTitle, '_');
        $slug = $slug !== '' ? $slug : 'requirement_submissions';

        return "{$slug}_submission_log_".now()->format('Y-m-d').".{$extension}";
    }
}
