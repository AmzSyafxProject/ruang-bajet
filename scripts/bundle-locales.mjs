// Keep the embedded, offline-safe dictionaries exactly aligned with the source.
import { readFileSync,writeFileSync } from 'node:fs';
const dict=Object.fromEntries(['ms','en'].map(l=>[l,JSON.parse(readFileSync(new URL('../locales/'+l+'.json',import.meta.url),'utf8'))]));
const file=new URL('../js/i18n.js',import.meta.url);
const s=readFileSync(file,'utf8'),next=s.replace(/\/\/ BEGIN BUNDLED LOCALES[^\n]*\nconst dict = [^\n]*;\n\/\/ END BUNDLED LOCALES/,()=> '// BEGIN BUNDLED LOCALES (generated from locales/*.json)\nconst dict = '+JSON.stringify(dict)+';\n// END BUNDLED LOCALES');
if(s===next&& !s.includes('const dict = '+JSON.stringify(dict)))throw Error('Locale bundle markers not found');
writeFileSync(file,next);
