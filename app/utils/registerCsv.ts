// Treat user text as text even if a spreadsheet would interpret it as a formula.
export function registerCsv(rows: (string | number)[][]): string {
    function cell(value: string | number) {
        if (typeof value === 'number') return value.toFixed(2).replace('.', ',');
        const text = value.replace(/[\r\n\t]/g, ' ');
        const prefix = /^\s*[=+@-]/.test(text) ? "'" : '';
        return '"' + prefix + text.replace(/"/g, '""') + '"';
    }
    return '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n');
}
