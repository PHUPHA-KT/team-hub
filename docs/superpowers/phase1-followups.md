# Phase 1 follow-ups

Deferred minor findings from phase-1 reviews (triaged: none block launch). Pick up in later phases.

- Task 2: minor (deferred): teams.name has no trim/empty check (core.sql:44)
- Task 2: minor (deferred): `grant update on profiles` covers is_admin/is_backup — Task 3 must not add self-update policy without column grant/guard (carry into T3 dispatch)
- Task 2: minor (deferred): exact-byte name uniqueness; restore of soft-deleted name may 23505
- Task 2: minor (deferred): search_path=public vs '' (all refs qualified)
- Task 2: minor (deferred): no pgTAP on helpers / display_name derivation / anon execute
- Task 3: minor (deferred): lead insert can spoof people.created_by (force created_by := auth.uid())
- Task 3: minor (deferred): missing tests — lead deleting another lead row (0 rows), backup cannot write, lead promote rejected
- Task 3: minor (deferred): policies call helpers per row; use (select fn()) form
- Task 3: minor (deferred): hard delete of soft-deleted team may raise misleading last-lead message; admin can add members to soft-deleted team
- Task 3: minor (deferred): teams.split_rotate/split_last accept any uuid (validate later)
- Task 4: minor (deferred): admin_link_account links soft-deleted people (add deleted_at is null)
- Task 4: minor (deferred): admin_link_account p_user null/unknown → raw behaviour/FK error
- Task 4: minor (deferred): audit team_id from NEW only on team_members team move
- Task 4: minor (deferred): database.types nullability of RPC fields (person_id etc. nullable) — T9 must treat as nullable
- Task 4: minor (deferred): audit_log policy per-row helper calls
- Task 5: minor (deferred): AuthProvider `initial` prop in effect deps; onAuthStateChange/getSession race benign (people.user_id is unique so maybeSingle safe)
- Task 6: minor (deferred): logout does not clear query cache (['teams','live'] has no userId)
- Task 6: minor (deferred, matters in phase 2): non-admin viewTeamId null/stale while select shows first team — derive effective team id
- Task 6: minor (deferred): data-theme stays light on login page after logout; login error text same for network failure; Sarabun not loaded (system fallback); TopBar/error-state tests missing
- Task 7: minor (deferred): TableCell className flex breaks td layout; createTeam sort=0 (use max+1); stale split_last silently nulled on save; global queryClient in api; 23505→ชื่อนี้มีอยู่แล้ว helper must not be copied blindly; test gaps (delete payload, lead save payload, AdminLayout redirect)
- Task 7: minor (deferred, controller browser check): sonner toast renders under dialog overlay (dim, hard to read) — raise Toaster z-index
- Task 8: minor (deferred): no pending-state guard on setRole/remove (double-click); admin picker behaviour untested; rename 23505/setRole/invalidation untested
- Task 8: minor (deferred): renamePerson empty-result toast untested; setRole/addMember/softDeletePerson lack .select() silent-RLS check (admin-only UI)
- Task 9: minor (deferred): checkbox no pending state (double-click sends twice)

## Rulings made during phase 1

- Ruling: act_as helper is not a separate tests/_helpers.sql; each pgTAP file defines it inside its own transaction (create or replace function in that txn, rolled back) — why: pg_prove runs every .sql in supabase/tests — cost if wrong: small duplication across 3 test files.
- Ruling: lead may delete own lead row (step down) only for self, last-lead guard applies — why: plan test case needs it, spec forbids leads removing OTHER leads — cost if wrong: a lead can leave a team they co-lead
- Ruling (T3 finding 2, conflicts with plan text "or in no team"): lead may rename only people in a team they lead, or unlinked people (user_id null) in no team — why: spec §5 gives leads no power over other accounts; renaming linked people enables impersonation — cost if wrong: lead must ask admin to fix a linked person's name
- Ruling (T7 Important, split contract unspecified): split_rotate excludes split_last; split_last is a fixed member always placed last, never inside the rotation — why: matches the old site's "คนสุดท้ายคงที่" meaning and prevents a double turn — cost if wrong: one-line change in T7 UI + phase-2 split RPC
- Ruling (final I1): lead_can_add_member also rejects persons linked to an admin or backup account; leads keep pulling in other unteamed people (linked or not) and may rename their own team members — why: spec §5 lets leads add unteamed people and every real person already has an account, so requiring user_id null would block normal use; the real impersonation risk is admin/backup identities — cost if wrong: a lead can rename a non-privileged linked person after adding them to own team (audit-logged, admin can revert)
- Ruling (final minor 2): non-admin people insert forces created_by=auth.uid(), created_at=now(), legacy_name=null — why: phase-5 migration maps by legacy_name — cost if wrong: leads can't set legacy_name (admin can)
