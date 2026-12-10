'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '../../../supabaseClient';
import { OrganizationPlan } from '../../../types';
import { toast } from 'sonner';
import Checkbox from '../../../components/UI/Checkbox';
import { Card, Field, GhostButton, PrimaryButton, SectionHeader } from '../../../components/SuperAdmin/AdminUI';

const PLANS: { value: OrganizationPlan; label: string; sub: string; defaults: { max_employees: number | null; max_projects: number | null } }[] = [
    { value: 'trial',    label: 'Trial',    sub: '30 Tage kostenlos',     defaults: { max_employees: 5,  max_projects: 10 } },
    { value: 'pro',      label: 'Pro',      sub: 'Kleine Agenturen',      defaults: { max_employees: 15, max_projects: 50 } },
    { value: 'agency',   label: 'Agency',   sub: 'Mittlere Agenturen',    defaults: { max_employees: 50, max_projects: 200 } },
    { value: 'internal', label: 'Intern',   sub: 'Eigene Test-Agentur',   defaults: { max_employees: null, max_projects: null } },
];

const INDUSTRIES = ['Werbeagentur', 'Designstudio', 'Filmproduktion', 'Markenagentur', 'Digitalagentur', 'PR-Agentur', 'Sonstige'];

function slugify(s: string) {
    return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
        .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export default function NewAgencyWizard() {
    const router = useRouter();

    const [step, setStep] = useState<1 | 2>(1);
    const [submitting, setSubmitting] = useState(false);

    const [name, setName] = useState('');
    const [slug, setSlug] = useState('');
    const [slugTouched, setSlugTouched] = useState(false);
    const [industry, setIndustry] = useState('Werbeagentur');
    const [plan, setPlan] = useState<OrganizationPlan>('trial');
    const [maxEmp, setMaxEmp] = useState<string>('5');
    const [maxProj, setMaxProj] = useState<string>('10');
    const [trialDays, setTrialDays] = useState<string>('30');
    const [notes, setNotes] = useState('');

    const [ownerName, setOwnerName] = useState('');
    const [ownerEmail, setOwnerEmail] = useState('');
    const [sendOwnerInvite, setSendOwnerInvite] = useState(true);
    const [extraEmails, setExtraEmails] = useState('');

    const handleNameChange = (v: string) => {
        setName(v);
        if (!slugTouched) setSlug(slugify(v));
    };

    const handlePlanChange = (p: OrganizationPlan) => {
        setPlan(p);
        const def = PLANS.find(x => x.value === p)?.defaults;
        if (def) {
            setMaxEmp(def.max_employees === null ? '' : String(def.max_employees));
            setMaxProj(def.max_projects === null ? '' : String(def.max_projects));
        }
    };

    const step1Valid = name.trim().length >= 2;
    const step2Valid = ownerEmail.includes('@');

    const handleSubmit = async () => {
        setSubmitting(true);

        const { data, error } = await supabase.rpc('create_organization_with_owner', {
            p_name:           name.trim(),
            p_slug:           slug.trim() || null,
            p_industry:       industry || null,
            p_plan:           plan,
            p_max_employees:  maxEmp === '' ? null : parseInt(maxEmp, 10),
            p_max_projects:   maxProj === '' ? null : parseInt(maxProj, 10),
            p_notes:          notes.trim() || null,
            p_owner_name:     ownerName.trim() || null,
            p_owner_email:    ownerEmail.trim() || null,
            p_trial_days:     parseInt(trialDays, 10) || 30,
        });

        if (error || !data) {
            toast.error('Fehler beim Anlegen: ' + (error?.message || 'unbekannt'));
            setSubmitting(false);
            return;
        }

        const orgId: string = (data as any).org_id;

        // Login-Links werden server-seitig erzeugt und als gebrandete Mail über Resend versendet
        const { data: { session } } = await supabase.auth.getSession();
        const sendInvite = async (email: string, empName: string, empRole: 'admin' | 'user'): Promise<string | null> => {
            const res = await fetch('/api/invite', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${session?.access_token ?? ''}`,
                },
                body: JSON.stringify({ email, name: empName, organizationId: orgId, role: empRole }),
            });
            if (res.ok) return null;
            const d = await res.json().catch(() => ({}));
            return d.error || res.statusText;
        };

        if (sendOwnerInvite && ownerEmail.trim()) {
            const inviteErr = await sendInvite(ownerEmail.trim(), ownerName.trim() || ownerEmail.split('@')[0], 'admin');
            if (inviteErr) toast.warning('Agentur angelegt, aber Login-Link nicht verschickt: ' + inviteErr);
        }

        const extras = extraEmails.split(/[,\n]/).map(e => e.trim()).filter(e => e.includes('@'));
        for (const email of extras) {
            // RPC: Anlegen + Audit + Limit-Check; Mail dann über die Route
            const { error: empErr } = await supabase.rpc('invite_employee_to_org', {
                p_org_id: orgId,
                p_name:   email.split('@')[0],
                p_email:  email,
                p_role:   'user',
            });
            const mailErr = empErr ? empErr.message : await sendInvite(email, email.split('@')[0], 'user');
            if (mailErr) toast.warning(`${email}: Einladung fehlgeschlagen (${mailErr})`);
        }

        toast.success(`Agentur "${name}" erfolgreich angelegt.`);
        router.push(`/admin/agencies/${orgId}`);
    };

    return (
        <div className="max-w-[680px] mx-auto">
            <SectionHeader title="Agentur anlegen" action={<span className="text-[13px] text-text-muted">Schritt {step} von 2</span>} />
            <form onSubmit={e => { e.preventDefault(); if (step === 1) { if (step1Valid) setStep(2); } else if (step2Valid && !submitting) handleSubmit(); }}>
                <Card className="space-y-5">
                    {step === 1 ? <>
                        <Field label="Name"><input autoFocus className="input-field" value={name} onChange={e => handleNameChange(e.target.value)} /></Field>
                        <div className="grid grid-cols-2 gap-5">
                            <Field label="Kürzel"><input className="input-field" value={slug} onChange={e => { setSlug(slugify(e.target.value)); setSlugTouched(true); }} /></Field>
                            <Field label="Branche"><select className="input-field" value={industry} onChange={e => setIndustry(e.target.value)}>{INDUSTRIES.map(i => <option key={i}>{i}</option>)}</select></Field>
                            <Field label="Plan" hint={PLANS.find(p => p.value === plan)?.sub}><select className="input-field" value={plan} onChange={e => handlePlanChange(e.target.value as OrganizationPlan)}>{PLANS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}</select></Field>
                            {plan === 'trial' && <Field label="Dauer in Tagen"><input type="number" min={1} max={365} className="input-field" value={trialDays} onChange={e => setTrialDays(e.target.value)} /></Field>}
                        </div>
                        <div className="grid grid-cols-2 gap-5">
                            <Field label="Max. Personen"><input type="number" min={1} placeholder="unbegrenzt" className="input-field" value={maxEmp} onChange={e => setMaxEmp(e.target.value)} /></Field>
                            <Field label="Max. Projekte"><input type="number" min={1} placeholder="unbegrenzt" className="input-field" value={maxProj} onChange={e => setMaxProj(e.target.value)} /></Field>
                        </div>
                        <Field label="Interne Notiz (optional)"><textarea rows={3} className="input-field resize-y" value={notes} onChange={e => setNotes(e.target.value)} /></Field>
                    </> : <>
                        <div className="grid grid-cols-2 gap-5">
                            <Field label="Name der verantwortlichen Person"><input autoFocus className="input-field" value={ownerName} onChange={e => setOwnerName(e.target.value)} /></Field>
                            <Field label="E-Mail"><input type="email" className="input-field" value={ownerEmail} onChange={e => setOwnerEmail(e.target.value)} /></Field>
                        </div>
                        <button type="button" role="checkbox" aria-checked={sendOwnerInvite} onClick={() => setSendOwnerInvite(v => !v)} className="flex items-center gap-3 text-[13px] text-text-primary"><Checkbox checked={sendOwnerInvite} size={18} /> Login-Link sofort per E-Mail senden</button>
                        <Field label="Weitere Personen (optional)" hint="Eine E-Mail-Adresse pro Zeile"><textarea rows={4} className="input-field resize-y" value={extraEmails} onChange={e => setExtraEmails(e.target.value)} /></Field>
                    </>}
                </Card>
                <div className="flex justify-end gap-2 mt-5">
                    {step === 1
                        ? <Link href="/admin/agencies" className="btn-ghost px-4">Abbrechen</Link>
                        : <GhostButton onClick={() => setStep(1)} disabled={submitting}>Zurück</GhostButton>}
                    <PrimaryButton type="submit" disabled={step === 1 ? !step1Valid : !step2Valid || submitting}>{step === 1 ? 'Weiter' : 'Agentur anlegen'}</PrimaryButton>
                </div>
            </form>
        </div>
    );
}
