import { AttendanceEntry } from '../types';
import { isoLocal } from './date';
import { MAX_SESSION_HOURS } from './attendanceValidation';

export function clockSummary(entries: AttendanceEntry[], now: number) {
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    const sessions = entries.filter(e => Date.parse(e.clock_in) <= now &&
        (!e.clock_out || Date.parse(e.clock_out) > +midnight))
        .sort((a, b) => Date.parse(a.clock_in) - Date.parse(b.clock_in));
    const open = sessions.find(e => !e.clock_out);
    const start = open && new Date(open.clock_in);
    const review = !!start && (isoLocal(start) !== isoLocal(midnight) || now - +start > MAX_SESSION_HOURS * 3600000);
    const milliseconds = sessions.reduce((sum, e) => {
        const end = e.clock_out ? Math.min(now, Date.parse(e.clock_out)) : now;
        return sum + Math.max(0, end - Math.max(+midnight, Date.parse(e.clock_in)));
    }, 0);
    return { sessions, open, review, seconds: Math.floor(milliseconds / 1000) };
}
