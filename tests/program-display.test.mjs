import test from 'node:test';import assert from 'node:assert/strict';
import {programObservationLabel} from '../shared/program-display.mjs';
test('program captions expose frame time and human-readable lag, preserving raw source provenance',()=>{
 const p=programObservationLabel({time:'1555',sourceTime:'155400',sourceAgeSeconds:60});assert.equal(p.label,'15:55 기준 · 1분 지연');assert.match(p.detail,/원본 15:54:00 · 60초 전/);
 assert.equal(programObservationLabel({time:'1555',sourceTime:'155455'}).label,'15:55 기준 · 1분 미만 지연');assert.match(programObservationLabel({time:'1555',sourceAgeSeconds:61}).label,/2분 지연/);
 assert.match(programObservationLabel({time:'1555',sourceAgeSeconds:0}).label,/지연 없음/);assert.match(programObservationLabel({time:'1555',sourceTime:'155600'}).label,/지연 확인 중/);assert.match(programObservationLabel().label,/미확인/);
});
