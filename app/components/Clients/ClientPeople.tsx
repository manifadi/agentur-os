import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Mail, MoreHorizontal, Phone, Plus } from 'lucide-react';
import { supabase } from '../../supabaseClient';
import { Client, ClientContact, Employee } from '../../types';
import ConfirmModal from '../Modals/ConfirmModal';
import ContactModal from '../Modals/ContactModal';
import PopMenu, { PopMenuItem } from '../UI/PopMenu';
import UserAvatar from '../UI/UserAvatar';

/** Ansprechpersonen. `compact` für die Übersicht: nur Name, Rolle und Kontaktwege. */
export default function ClientPeople({ client, me, contacts, setContacts, compact }: {
    client: Client;
    me: Employee;
    contacts: ClientContact[];
    setContacts: React.Dispatch<React.SetStateAction<ClientContact[]>>;
    compact?: boolean;
}) {
    const { t } = useTranslation();
    const [form, setForm] = useState<Partial<ClientContact> | null>(null);
    const [deleting, setDeleting] = useState<ClientContact | null>(null);

    const save = async (c: Partial<ClientContact>) => {
        const values = { name: c.name, salutation: c.salutation ?? null, role: c.role || null, email: c.email || null, phone: c.phone || null };
        const query = c.id
            ? supabase.from('client_contacts').update(values).eq('id', c.id)
            : supabase.from('client_contacts').insert([{ ...values, client_id: client.id, organization_id: client.organization_id }]);
        const { data, error } = await query.select().single();
        if (error) throw error;
        setContacts(list => [...list.filter(x => x.id !== data.id), data as ClientContact].sort((a, b) => a.name.localeCompare(b.name)));
    };
    const remove = async () => {
        const id = deleting!.id;
        setDeleting(null);
        const { error } = await supabase.from('client_contacts').delete().eq('id', id);
        if (error) { console.error('[Kontakt]', error.message); toast.error(t('clients.contactDeleteError')); return; }
        setContacts(list => list.filter(x => x.id !== id));
    };

    return (
        <section>
            <div className="flex items-center justify-between gap-3 mb-4">
                <h2 className="ds-title">{t('clients.contacts')}</h2>
                <button type="button" onClick={() => setForm({})} aria-label={t('clients.contactNew')} title={t('clients.contactNew')} className="side-icon-btn"><Plus size={16} /></button>
            </div>
            {contacts.length === 0 && <p className="text-[13px] text-text-muted">{t('clients.noContacts')}</p>}
            <ul className={compact ? 'space-y-1' : 'divide-y divide-[var(--border-default)]'}>
                {contacts.map(c => (
                    <li key={c.id} className={`flex items-center gap-3 min-w-0 ${compact ? 'py-2' : 'py-4'}`}>
                        <UserAvatar name={c.name} size="sm" />
                        <span className="flex-1 min-w-0">
                            <span className="block truncate text-[13px] font-medium text-text-primary">{c.name}</span>
                            {c.role && <span className="block truncate text-[12px] text-text-muted">{c.role}</span>}
                        </span>
                        {!compact && <span className="hidden md:block flex-1 min-w-0 text-[13px] text-text-secondary"><span className="block truncate">{c.email}</span><span className="block truncate text-text-muted">{c.phone}</span></span>}
                        {c.email && <a href={`mailto:${c.email}`} title={c.email} aria-label={c.email} className="side-icon-btn"><Mail size={15} /></a>}
                        {c.phone && <a href={`tel:${c.phone.replace(/\s/g, '')}`} title={c.phone} aria-label={c.phone} className="side-icon-btn"><Phone size={15} /></a>}
                        {!compact && (
                            <PopMenu title={t('project.options')} align="right" width={170} buttonClass="side-icon-btn" button={<MoreHorizontal size={16} />}>
                                <PopMenuItem onClick={() => setForm(c)}>{t('common.edit')}</PopMenuItem>
                                {me.role === 'admin' && <PopMenuItem danger onClick={() => setDeleting(c)}>{t('common.delete')}</PopMenuItem>}
                            </PopMenu>
                        )}
                    </li>
                ))}
            </ul>
            <ContactModal isOpen={!!form} contact={form} onClose={() => setForm(null)} onSave={save} />
            <ConfirmModal isOpen={!!deleting} type="danger" title={t('clients.contactDeleteTitle')} message={t('clients.deleteText', { name: deleting?.name })} confirmText={t('common.delete')} cancelText={t('common.cancel')} onConfirm={remove} onCancel={() => setDeleting(null)} />
        </section>
    );
}
