import document from './data/value-chains.json' with {type:'json'};
import {canonicalSector} from '../shared/sector-classification.mjs';
export const sectorNoteHref=sector=>{const name=canonicalSector(sector)||sector,entry=document.sectors.find(e=>e.sector===name);return '#'+(entry?.notePath||'stockmap/sector/'+encodeURIComponent(name));};
