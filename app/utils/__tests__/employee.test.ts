import { describe, it, expect } from 'vitest';
import { findOwnEmployee } from '../employee';

const e = (o: any) => ({ id: 'x', name: 'N', initials: 'N', ...o });
const session = { user: { id: 'u1', email: 'max@firma.at' } };

describe('findOwnEmployee', () => {
    it('bevorzugt user_id vor E-Mail', () => {
        const list = [e({ id: 'a', email: 'max@firma.at' }), e({ id: 'b', user_id: 'u1' })];
        expect(findOwnEmployee(list, session)?.id).toBe('b');
    });
    it('vergleicht E-Mail ohne Groß-/Kleinschreibung', () => {
        expect(findOwnEmployee([e({ id: 'a', email: 'Max@Firma.at ' })], session)?.id).toBe('a');
    });
    it('ordnet ohne Session oder ohne E-Mail niemanden zu', () => {
        expect(findOwnEmployee([e({ id: 'a' })], null)).toBeUndefined();
        expect(findOwnEmployee([e({ id: 'a' })], { user: { id: 'u9' } })).toBeUndefined();
    });
});
