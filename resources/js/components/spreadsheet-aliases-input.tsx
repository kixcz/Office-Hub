import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';

interface SpreadsheetAliasesInputProps {
    aliases: string[];
    onChange: (aliases: string[]) => void;
    placeholder?: string;
    compact?: boolean;
}

export function SpreadsheetAliasesInput({
    aliases,
    onChange,
    placeholder = 'e.g. Panaligan, K. or K. Panaligan',
    compact = false,
}: SpreadsheetAliasesInputProps) {
    const [draft, setDraft] = useState('');

    const addAliasesFromRaw = (raw: string) => {
        const parts = raw
            .split(/[\r\n;|]+/)
            .map((part) => part.trim())
            .filter(Boolean);

        if (parts.length === 0) {
            return;
        }

        const next = [...aliases];
        const existingLower = new Set(next.map((a) => a.toLowerCase()));

        for (const part of parts) {
            const lower = part.toLowerCase();
            if (!existingLower.has(lower)) {
                existingLower.add(lower);
                next.push(part);
            }
        }

        onChange(next);
        setDraft('');
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' || e.key === ';') {
            e.preventDefault();
            addAliasesFromRaw(draft);
        } else if (e.key === 'Backspace' && draft === '' && aliases.length > 0) {
            onChange(aliases.slice(0, -1));
        }
    };

    const handleRemove = (index: number) => {
        onChange(aliases.filter((_, i) => i !== index));
    };

    return (
        <div className="space-y-2">
            {aliases.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                    {aliases.map((alias, idx) => (
                        <span
                            key={`${alias}-${idx}`}
                            className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-amber-800 dark:text-amber-300"
                        >
                            <span>{alias}</span>
                            {idx === 0 && (
                                <span className="rounded bg-amber-500/20 px-1 text-[9px] font-sans font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-200">
                                    Primary
                                </span>
                            )}
                            <button
                                type="button"
                                onClick={() => handleRemove(idx)}
                                className="ml-0.5 rounded-sm p-0.5 text-amber-700/70 hover:bg-amber-500/20 hover:text-amber-900 dark:text-amber-300/70 dark:hover:text-amber-100"
                                title={`Remove alias "${alias}"`}
                            >
                                <X className="h-3 w-3" />
                            </button>
                        </span>
                    ))}
                </div>
            )}

            <div className="flex items-center gap-1.5">
                <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleKeyDown}
                    onBlur={() => {
                        if (draft.trim() !== '') {
                            addAliasesFromRaw(draft);
                        }
                    }}
                    placeholder={placeholder}
                    className={`flex w-full rounded-md border border-input bg-background px-3 py-1 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        compact ? 'h-8' : 'h-9'
                    }`}
                />
                <button
                    type="button"
                    onClick={() => addAliasesFromRaw(draft)}
                    disabled={draft.trim() === ''}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-md border border-input bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 disabled:cursor-not-allowed disabled:opacity-50 ${
                        compact ? 'h-8' : 'h-9'
                    }`}
                >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                </button>
            </div>

            <p className="text-[10.5px] text-muted-foreground">
                Press <kbd className="rounded border border-border bg-muted px-1 py-0.2 font-mono text-[10px]">Enter</kbd> or click <strong>Add</strong> for each alias. Commas inside names (e.g. <span className="font-mono">Panaligan, K.</span>) are preserved; separate pasted lists with semicolons or new lines.
            </p>
        </div>
    );
}
