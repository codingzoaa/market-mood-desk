import test from 'node:test';import assert from 'node:assert/strict';
import {classifyLsThemes} from '../worker/ls-theme-classification.mjs';
import {isPreferredStock,shareClass} from '../shared/share-class.mjs';
import {resolveListedIssuer,verifyKindIdentity,VERIFICATION_METHOD} from '../worker/stock-verification.mjs';
const at='2026-12-08T11:00:00.000Z',stock={symbol:'799999',name:'테스트',market:'KOSDAQ'};
const pending={...stock,sector:'기타',subSector:'기타',verification:{method:VERIFICATION_METHOD,status:'pending',reason:'INDUSTRY_REQUIRES_REVIEW',sourceUrl:'https://kind.krx.co.kr'}};
test('LS reported themes classify only identity-verified pending issuers and retain source and exact labels',()=>{
 const row=classifyLsThemes(pending,[{tmname:'로봇'},{tmname:'인공지능(AI)'}],at);assert.equal(row.sector,'로봇');assert.equal(row.reviewRequired,false);assert.deepEqual(row.themes,['로봇','인공지능(AI)']);assert.equal(row.verification.classificationMethod,'LS_T1532_THEME_V1');assert.equal(row.verification.themeCheckedAt,at);
 for(const reason of ['NO_OFFICIAL_ISSUER','ISSUER_IDENTITY_MISMATCH']){const bad={...pending,verification:{...pending.verification,reason}};assert.equal(classifyLsThemes(bad,[{tmname:'로봇'}],at),bad);}
 assert.equal(classifyLsThemes(pending,[],at),pending);assert.equal(classifyLsThemes(pending,[{tmname:'관리종목'},{tmname:'우선주'},{tmname:'상승률 상위'}],at),pending);
});
test('preferred suffixes are typed explicitly and link only to one exact market-matched issuer',()=>{
 for(const name of ['대원전선우','삼성전자우','현대차2우B'])assert.equal(isPreferredStock(name),true);assert.equal(shareClass('삼성전자'),'common');
 const s={symbol:'006345',name:'대원전선우',market:'KOSPI'},issuer={symbol:'006340',name:'대원전선',market:'KOSPI',industry:'절연선 및 케이블 제조업',products:'전선,통신케이블'};
 const linked=resolveListedIssuer(s,new Map([[issuer.symbol,issuer]]));assert.equal(linked.symbol,'006340');const result=verifyKindIdentity(s,linked,at);assert.equal(result.shareClass,'preferred');assert.notEqual(result.verification.reason,'NO_OFFICIAL_ISSUER');assert.notEqual(result.verification.reason,'ISSUER_IDENTITY_MISMATCH');
 assert.equal(resolveListedIssuer({...s,market:'KOSDAQ'},new Map([[issuer.symbol,issuer]])),undefined);
});
test('reviewed code-specific aliases fix truncated LS names without allowing arbitrary prefix matches',()=>{
 for(const [symbol,name,official,market] of [['478340','나라스페이스테크놀로','나라스페이스테크놀로지','KOSDAQ'],['001820','삼화콘덴서','삼화콘덴서공업','KOSPI']]){
 const s={symbol,name,market},issuer={symbol,name:official,market,industry:'전자부품 제조업',products:'콘덴서'};const row=verifyKindIdentity(s,issuer,at);assert.notEqual(row.verification.reason,'ISSUER_IDENTITY_MISMATCH');assert.equal(row.verification.identityAlias,true);
 assert.equal(verifyKindIdentity({...s,symbol:'999999'},{...issuer,symbol:'999999'},at).verification.reason,'ISSUER_IDENTITY_MISMATCH');
 }
});
