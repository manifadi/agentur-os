import {describe,it,expect} from 'vitest';
import {storageDocument,canonicalFile,mapFileValues} from '../privateFiles';
const origin='https://lkyqohkdxmchrjicvurn.supabase.co';
describe('private file references',()=>{
 it('resolves only private files of the configured project',()=>{
  expect(storageDocument(origin+'/storage/v1/object/public/documents/org/a%20b.pdf',origin)).toEqual({bucket:'documents',path:'org/a b.pdf'});
  expect(storageDocument('https://foreign.example/storage/v1/object/public/documents/a',origin)).toBeNull();
  expect(storageDocument(origin+'/storage/v1/object/public/avatars/a',origin)).toBeNull();
 });
 it('keeps stable references when a signed URL is saved',()=>{
  expect(canonicalFile(origin+'/storage/v1/object/sign/documents/org/a%20b.pdf?token=secret',origin)).toBe(origin+'/storage/v1/object/public/documents/org/a%20b.pdf');
 });
 it('handles malformed encoding without failing application reads',()=>expect(storageDocument(origin+'/storage/v1/object/public/documents/%xx',origin)).toBeNull());
 it('handles nested arrays and preserves other values',async()=>{
  expect(await mapFileValues({url:'a',images:['b',null],hours:2},async x=>x+'!')).toEqual({url:'a!',images:['b!',null],hours:2});
 });
});
