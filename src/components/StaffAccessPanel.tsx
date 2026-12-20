"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Check,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";

interface StaffMemberItem {
  id: string;
  staff_name: string;
  is_active: boolean;
  created_at: string;
}

function generateRandomPin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function StaffAccessPanel() {
  const [loading, setLoading] = useState(true);
  const [requireStaffPin, setRequireStaffPin] = useState(false);
  const [pinVersion, setPinVersion] = useState(1);
  const [staff, setStaff] = useState<StaffMemberItem[]>([]);
  const [newName, setNewName] = useState("");
  const [newPin, setNewPin] = useState(() => generateRandomPin());
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [migrationPending, setMigrationPending] = useState(false);
  const [revealedPinBanner, setRevealedPinBanner] = useState<{
    name: string;
    pin: string;
  } | null>(null);

  async function fetchStaffSettings(): Promise<void> {
    try {
      const res = await fetch("/api/staff-pins", { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as {
        requireStaffPin?: boolean;
        pinVersion?: number;
        staff?: StaffMemberItem[];
        migrationPending?: boolean;
        error?: string;
      };
      if (!res.ok) {
        if (data.migrationPending) {
          setMigrationPending(true);
        }
        return;
      }
      setMigrationPending(false);
      setRequireStaffPin(Boolean(data.requireStaffPin));
      setPinVersion(data.pinVersion ?? 1);
      setStaff(data.staff ?? []);
    } catch {
      // Silent fail on network error
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetch("/api/staff-pins", { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          requireStaffPin?: boolean;
          pinVersion?: number;
          staff?: StaffMemberItem[];
          migrationPending?: boolean;
        };
        if (!active) return;
        if (!res.ok) {
          if (data.migrationPending) setMigrationPending(true);
          return;
        }
        setMigrationPending(false);
        setRequireStaffPin(Boolean(data.requireStaffPin));
        setPinVersion(data.pinVersion ?? 1);
        setStaff(data.staff ?? []);
      })
      .catch(() => {
        // Silent fail on network error
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleToggleRequirePin() {
    const nextValue = !requireStaffPin;
    setBusyAction("toggle");
    setErrorMsg(null);
    try {
      const res = await fetch("/api/staff-pins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_require_pin",
          requireStaffPin: nextValue,
        }),
      });
      const data = (await res.json()) as {
        requireStaffPin?: boolean;
        migrationPending?: boolean;
        error?: string;
      };
      if (!res.ok) {
        if (data.migrationPending) setMigrationPending(true);
        setErrorMsg(data.error || "Could not update PIN lock setting.");
        return;
      }
      setMigrationPending(false);
      setRequireStaffPin(Boolean(data.requireStaffPin));
    } catch {
      setErrorMsg("Network error while updating PIN lock.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAddStaff(e: FormEvent) {
    e.preventDefault();
    const trimmedName = newName.trim();
    const trimmedPin = newPin.trim();
    if (!trimmedName || !/^\d{4}$/.test(trimmedPin)) {
      setErrorMsg("Enter a staff name and a 4-digit numeric PIN.");
      return;
    }

    setBusyAction("add");
    setErrorMsg(null);
    try {
      const res = await fetch("/api/staff-pins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          staffName: trimmedName,
          pin: trimmedPin,
        }),
      });
      const data = (await res.json()) as {
        staff?: StaffMemberItem;
        migrationPending?: boolean;
        error?: string;
      };
      if (!res.ok || !data.staff) {
        if (data.migrationPending) setMigrationPending(true);
        setErrorMsg(data.error || "Could not add staff member.");
        return;
      }
      setMigrationPending(false);
      setStaff((prev) => [...prev, data.staff!]);
      setRevealedPinBanner({ name: trimmedName, pin: trimmedPin });
      setNewName("");
      setNewPin(generateRandomPin());
    } catch {
      setErrorMsg("Network error while adding staff member.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleResetStaffPin(member: StaffMemberItem) {
    const nextPin = generateRandomPin();
    setBusyAction(`reset-${member.id}`);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/staff-pins", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: member.id, newPin: nextPin }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || "Could not reset PIN.");
        return;
      }
      setRevealedPinBanner({ name: member.staff_name, pin: nextPin });
    } catch {
      setErrorMsg("Network error while resetting PIN.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleToggleMemberActive(member: StaffMemberItem) {
    setBusyAction(`active-${member.id}`);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/staff-pins", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: member.id, isActive: !member.is_active }),
      });
      const data = (await res.json()) as {
        staff?: StaffMemberItem;
        error?: string;
      };
      if (!res.ok || !data.staff) {
        setErrorMsg(data.error || "Could not update staff status.");
        return;
      }
      setStaff((prev) =>
        prev.map((item) => (item.id === member.id ? data.staff! : item)),
      );
    } catch {
      setErrorMsg("Network error while updating staff status.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteStaff(member: StaffMemberItem) {
    setBusyAction(`del-${member.id}`);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/staff-pins?id=${encodeURIComponent(member.id)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        setErrorMsg("Could not remove staff member.");
        return;
      }
      setStaff((prev) => prev.filter((item) => item.id !== member.id));
    } catch {
      setErrorMsg("Network error while removing staff member.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRevokeAllSessions() {
    setBusyAction("revoke");
    setErrorMsg(null);
    try {
      const res = await fetch("/api/staff-pins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke_all_sessions" }),
      });
      const data = (await res.json()) as {
        pinVersion?: number;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || "Could not revoke device sessions.");
        return;
      }
      setPinVersion(data.pinVersion ?? pinVersion + 1);
    } catch {
      setErrorMsg("Network error while revoking sessions.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <section
      aria-labelledby="staff-access-heading"
      className="mb-8 rounded-xl border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-utility-blue/10 text-utility-blue">
            <KeyRound className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="staff-access-heading"
                className="text-base font-semibold tracking-tight text-ink"
              >
                Team PINs (4-Digit Worker Lock)
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  requireStaffPin
                    ? "border-action-green/30 bg-action-green/10 text-action-green"
                    : "border-border bg-canvas-muted text-ink-muted"
                }`}
              >
                {requireStaffPin ? "PIN Required" : "Open Access (No PIN)"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink-muted">
              Prevent unauthorized submissions. Workers enter their 4-digit PIN
              once per phone (lasts 30 days) and their name fills in
              automatically on every check.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || busyAction === "toggle"}
            onClick={handleToggleRequirePin}
            aria-pressed={requireStaffPin}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
              requireStaffPin
                ? "border-action-green bg-action-green text-white"
                : "border-border bg-canvas text-ink hover:bg-canvas-muted"
            }`}
          >
            {busyAction === "toggle" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            {requireStaffPin
              ? "Worker PIN: On"
              : "Require Worker PIN"}
          </button>

          {requireStaffPin ? (
            <button
              type="button"
              disabled={busyAction === "revoke"}
              onClick={handleRevokeAllSessions}
              title={`Session generation v${pinVersion}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-ink-muted transition-colors hover:border-alert-red/40 hover:text-alert-red disabled:opacity-50"
            >
              {busyAction === "revoke" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Sign Out All Worker Devices
            </button>
          ) : null}
        </div>
      </div>

      {migrationPending ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              Database setup required: run{" "}
              <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px]">
                supabase/migrations/007_staff_pin_and_photo_hash.sql
              </code>{" "}
              in your Supabase SQL Editor to enable 4-digit Staff PINs.
            </span>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              void fetchStaffSettings();
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-amber-600/30 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-50 disabled:opacity-50"
          >
            <RefreshCw className="h-3 w-3" />
            Retry Check
          </button>
        </div>
      ) : null}

      {requireStaffPin && staff.length === 0 && !loading && !migrationPending ? (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            PIN lock is enabled, but you haven&apos;t added any staff PINs yet.
            Add at least one staff member below so your team can submit logs.
          </span>
        </div>
      ) : null}

      {errorMsg ? (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-alert-red/30 bg-alert-red/5 px-3 py-2 text-xs font-medium text-alert-red"
        >
          {errorMsg}
        </div>
      ) : null}

      {revealedPinBanner ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-action-green/30 bg-action-green/10 px-3.5 py-2.5 text-xs text-ink">
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 text-action-green" />
            <span>
              Share this 4-digit PIN with{" "}
              <strong>{revealedPinBanner.name}</strong>:{" "}
              <code className="rounded bg-white px-2 py-0.5 font-mono text-sm font-bold text-ink">
                {revealedPinBanner.pin}
              </code>{" "}
              (saved securely)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setRevealedPinBanner(null)}
            className="text-xs font-semibold text-ink-muted hover:text-ink"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <form
        onSubmit={handleAddStaff}
        className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-end"
      >
        <div className="flex-1">
          <label
            htmlFor="staff-name-input"
            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
          >
            Staff Name
          </label>
          <input
            id="staff-name-input"
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="e.g. Ramesh Kumar"
            maxLength={60}
            className="mt-1 h-9 w-full rounded-lg border border-border bg-canvas px-3 text-xs text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
          />
        </div>
        <div className="w-full sm:w-44">
          <label
            htmlFor="staff-pin-input"
            className="block text-[11px] font-semibold uppercase tracking-wide text-ink-muted"
          >
            4-Digit PIN
          </label>
          <div className="mt-1 flex items-center gap-1.5">
            <input
              id="staff-pin-input"
              type="text"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              value={newPin}
              onChange={(e) =>
                setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))
              }
              className="h-9 w-full rounded-lg border border-border bg-canvas px-3 font-mono text-sm font-bold tracking-widest text-ink focus:border-ink focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setNewPin(generateRandomPin())}
              title="Generate random 4-digit PIN"
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-border bg-canvas px-2.5 text-xs font-medium text-ink-muted hover:bg-canvas-muted hover:text-ink"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <button
          type="submit"
          disabled={busyAction === "add" || loading}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-ink px-4 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {busyAction === "add" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Plus className="h-3.5 w-3.5" />
          )}
          Add Staff PIN
        </button>
      </form>

      {staff.length > 0 ? (
        <div className="mt-4 overflow-hidden rounded-lg border border-border">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-canvas-muted/60 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                <th className="px-3 py-2">Staff Member</th>
                <th className="px-3 py-2">PIN</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {staff.map((member) => (
                <tr key={member.id} className="hover:bg-canvas/50">
                  <td className="px-3 py-2 font-medium text-ink">
                    {member.staff_name}
                  </td>
                  <td className="px-3 py-2 font-mono text-ink-muted">••••</td>
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      disabled={busyAction === `active-${member.id}`}
                      onClick={() => handleToggleMemberActive(member)}
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        member.is_active
                          ? "border-action-green/30 bg-action-green/10 text-action-green"
                          : "border-border bg-canvas-muted text-ink-muted"
                      }`}
                    >
                      {member.is_active ? "Active" : "Paused"}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyAction === `reset-${member.id}`}
                        onClick={() => handleResetStaffPin(member)}
                        className="rounded border border-border bg-canvas px-2 py-1 text-[11px] font-medium text-ink hover:bg-canvas-muted"
                      >
                        Regenerate PIN
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === `del-${member.id}`}
                        onClick={() => handleDeleteStaff(member)}
                        aria-label={`Remove ${member.staff_name}`}
                        className="rounded p-1 text-ink-muted hover:bg-alert-red/10 hover:text-alert-red"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
