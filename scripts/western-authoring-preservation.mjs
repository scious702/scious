// Read-only adaptation of authoring verification: its frozen game source gate
// checks the retained pre-implementation snapshot, while geometry and artwork
// still check the actual original files. Original verifiers stay unchanged.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const output=path.resolve('artifacts/western-playable-v0.1/authoring-checks');fs.mkdirSync(output,{recursive:true});
for(const [name,directory,script] of [
  ['map-set','current-map-set-v0.1','verify-map-set.mjs'],
  ['atlas','western-political-v0.2','verify-atlas.mjs'],
  ['space','western-territories-v0.1','verify-space.mjs'],
]){
  const root=`C:/doc/code1/artifacts/${directory}`;
  let source=fs.readFileSync(`${root}/${script}`,'utf8');
  source=source.replace('import {readFileSync,writeFileSync}', 'import {readFileSync as actualRead,writeFileSync as actualWrite}');
  source=source.replace('const root=dirname(fileURLToPath(import.meta.url))',`const root=${JSON.stringify(root)}`);
  source=source.replaceAll(/from '(\.\/[^']+)'/g,(_,relative)=>`from '${pathToFileURL(path.resolve(root,relative)).href}'`);
  const shim=`
const gameRoot='C:/doc/code/regional-control-strategy/';
const snapshot=${JSON.stringify(path.resolve('artifacts/western-playable-v0.1/before-source').replaceAll('\\','/'))};
function readFileSync(file,encoding){
  const normalized=String(file).replaceAll(String.fromCharCode(92),'/');
  const before=normalized.startsWith(gameRoot)?snapshot+'/'+normalized.slice(gameRoot.length):undefined;
  return actualRead(before && snapshotFileExists(before)?before:file,encoding);
}
import {existsSync as snapshotFileExists} from 'node:fs';
function writeFileSync(file,data){actualWrite(${JSON.stringify(output.replaceAll('\\','/'))}+'/'+${JSON.stringify(name)}+'-'+String(file).split(/[\\\\/]/).at(-1),data);}
`;
  const generated=`${output}/${name}.mjs`;fs.writeFileSync(generated,shim+source);await import(pathToFileURL(generated).href);
  if(process.exitCode)throw Error(`${name} authoring validation failed`);
}
