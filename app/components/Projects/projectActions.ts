import { toast } from 'sonner';
import i18n from '../../i18n/config';
import { supabase } from '../../supabaseClient';
import { Employee, Project } from '../../types';

/** Aktionen, die es in der Projektliste und im Projekt selbst gibt. */

export const isFavorite = (employee: Employee | undefined | null, projectId: string) =>
    !!employee?.dashboard_config?.favoriteProjectIds?.includes(projectId);

export async function toggleFavorite(employee: Employee, projectId: string) {
    const favorites = employee.dashboard_config?.favoriteProjectIds || [];
    const { error } = await supabase.from('employees').update({
        dashboard_config: {
            ...employee.dashboard_config,
            widgets: employee.dashboard_config?.widgets || [],
            favoriteProjectIds: favorites.includes(projectId) ? favorites.filter(id => id !== projectId) : [...favorites, projectId],
        },
    }).eq('id', employee.id);
    if (error) toast.error(i18n.t('projects.saveError'));
}

export async function copyProjectLink(projectId: string) {
    try {
        await navigator.clipboard.writeText(`${window.location.origin}/projekte/${projectId}`);
        toast.success(i18n.t('project.linkCopied'));
    } catch { toast.error(i18n.t('project.linkError')); }
}

/** Kopiert Projekt samt Kalkulation. Gibt die ID der Kopie zurück, bei einem Fehler null. */
export async function duplicateProject(project: Project, targetClientId: string): Promise<string | null> {
    try {
        // 1. Fetch source details (sections and positions)
        const { data: sourceSections, error: secErr } = await supabase
            .from('project_sections')
            .select('*, project_positions(*)')
            .eq('project_id', project.id);

        if (secErr) throw secErr;

        // 2. Generate new job number
        const yearShort = new Date().getFullYear().toString().slice(-2);
        const prefix = `${yearShort}_`;

        const { data: latestProjectData } = await supabase
            .from('projects')
            .select('job_number')
            .ilike('job_number', `${prefix}%`)
            .order('job_number', { ascending: false })
            .limit(1)
            .maybeSingle();

        let nextNum = 1;
        if (latestProjectData && latestProjectData.job_number) {
            const parts = latestProjectData.job_number.split('_');
            if (parts.length === 2 && !isNaN(parseInt(parts[1]))) {
                nextNum = parseInt(parts[1]) + 1;
            }
        }

        const nextJobNumber = `${prefix}${nextNum.toString().padStart(4, '0')}`;

        // 3. Create new project
        const { data: newProject, error: projErr } = await supabase
            .from('projects')
            .insert([{
                title: `${project.title} (${i18n.t('calc.copy')})`,
                job_number: nextJobNumber,
                client_id: targetClientId,
                organization_id: project.organization_id,
                project_manager_id: project.project_manager_id,
                status: 'Bearbeitung',
                deadline: project.deadline,
                google_doc_url: project.google_doc_url,
                contract_intro: project.contract_intro,
                contract_outro: project.contract_outro,
                invoice_contact_id: project.invoice_contact_id
            }])
            .select()
            .single();

        if (projErr) throw projErr;

        // 3. Duplicate sections and positions
        for (const section of (sourceSections || [])) {
            const { data: newSection, error: newSecErr } = await supabase
                .from('project_sections')
                .insert([{
                    project_id: newProject.id,
                    organization_id: project.organization_id,
                    title: section.title,
                    description: section.description,
                    order_index: section.order_index
                }])
                .select()
                .single();

            if (newSecErr) throw newSecErr;

            if (section.project_positions && section.project_positions.length > 0) {
                const newPositions = section.project_positions.map((p: any) => ({
                    project_id: newProject.id,
                    organization_id: project.organization_id,
                    section_id: newSection.id,
                    title: p.title,
                    description: p.description,
                    quantity: p.quantity,
                    unit: p.unit,
                    unit_price: p.unit_price,
                    order_index: p.order_index,
                    position_nr: p.position_nr,
                    is_external: p.is_external,
                    purchase_price: p.purchase_price
                }));

                const { error: newPosErr } = await supabase
                    .from('project_positions')
                    .insert(newPositions);

                if (newPosErr) throw newPosErr;
            }
        }

        toast.success(i18n.t('project.duplicated', { title: project.title }));
        return newProject.id;
    } catch (err: any) {
        console.error('Duplication error:', err);
        toast.error(`${i18n.t('project.duplicateError')} ${err.message}`);
        return null;
    }
}
