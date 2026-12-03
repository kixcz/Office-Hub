<?php

namespace App\Http\Middleware;

use App\Services\PortalContextService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnforceActiveRoleContext
{
    public function __construct(protected PortalContextService $portalService) {}

    /**
     * Handle an incoming request.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        // Guest requests pass through to auth middleware
        if (! $user) {
            return $next($request);
        }

        // Initialize active portal assignment context
        $active = $this->portalService->getActiveAssignment($user, $request);

        // 1. Enforce VPAA Routes isolation (exact segment match, e.g. /vpaa or /vpaa/*)
        if ($request->is('vpaa', 'vpaa/*')) {
            if ($active['portal_type'] !== 'vpaa' && $active['portal_type'] !== 'institution_super_admin') {
                abort(403, "Access Denied. Your active workspace context is '{$active['display_label']}'. To access academic executive oversight, please switch to the VPAA Academic Executive portal using the header switcher.");
            }
        }

        // 2. Enforce VPAF Routes isolation (exact segment match, e.g. /vpaf or /vpaf/*)
        if ($request->is('vpaf', 'vpaf/*')) {
            if ($active['portal_type'] !== 'vpaf' && $active['portal_type'] !== 'institution_super_admin') {
                abort(403, "Access Denied. Your active workspace context is '{$active['display_label']}'. To access executive oversight, please switch to the VPAF Executive portal using the header switcher.");
            }
        }

        // 3. Enforce Institution Super Admin Routes isolation (exact segment match, e.g. /institution or /institution/*)
        if ($request->is('institution', 'institution/*')) {
            if ($active['portal_type'] !== 'institution_super_admin') {
                abort(403, "Access Denied. Your active workspace context is '{$active['display_label']}'. To access central governance, please switch to the Institution Super Admin portal using the header switcher.");
            }
        }

        // 4. Enforce Faculty Self-Service Portal isolation (strictly /faculty or /faculty/*, NOT /faculty-attendance)
        if ($request->is('faculty', 'faculty/*')) {
            if ($active['portal_type'] !== 'faculty') {
                // If the user has a faculty assignment, instruct them to switch
                $available = $this->portalService->getUserAvailableAssignments($user);
                $hasFaculty = $available->contains('portal_type', 'faculty');

                if ($hasFaculty) {
                    abort(403, "Access Denied. Your active workspace context is '{$active['display_label']}'. To access your personal faculty classes and submissions, please switch to your Faculty workspace using the header switcher.");
                } else {
                    abort(403, 'Access Denied. You do not have an active Faculty Member assignment.');
                }
            }
        }

        $request->attributes->set('active_portal_context', $active);

        return $next($request);
    }
}
