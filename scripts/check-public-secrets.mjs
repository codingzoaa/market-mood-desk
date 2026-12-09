import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const rules=[
 {kind:'github-token',pattern:/\bgh[pousr]_[A-Za-z0-9]{36,}\b/g},
 {kind:'github-fine-grained-token',pattern:/\bgithub_pat_[A-Za-z0-9_]{70,}\b/g},
 {kind:'aws-access-key-id',pattern:/\bAKIA[0-9A-Z]{16}\b/g},
 {kind:'private-key',pattern:/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]{64,}?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g},
];
export function findPublicSecrets(text,path){
 return rules.flatMap(({kind,pattern})=>[...text.matchAll(new RegExp(pattern.source,pattern.flags))].map(match=>({path,line:text.slice(0,match.index).split('\n').length,kind})));
}
export function checkPublicSecrets(){
 const paths=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean),findings=[];
 for(const path of paths){let bytes;try{bytes=readFileSync(path);}catch{continue;}if(bytes.includes(0))continue;findings.push(...findPublicSecrets(bytes.toString('utf8'),path));}
 if(findings.length){for(const finding of findings)console.error(`${finding.path}:${finding.line} ${finding.kind}`);throw Error('PUBLIC_SECRET_PATTERN_FOUND');}
 console.log(`Checked ${paths.length} tracked paths for supported high-confidence credential patterns; no credential values are logged.`);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))checkPublicSecrets();
