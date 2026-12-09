import type {ScoreInput} from './close-score';
import manifest from './data/close-review-index.json';
import {createReviewLoader} from '../shared/close-review-archive.mjs';
export type CloseSector={name:string;status:'NEW'|'HOT'|'RE'|'WEAK';kind:string;leader:string;leaderSymbol?:string;breadthSector?:string;breadthGroup?:string;companions:string;reason:string;outlook:string;change:string;sourceIds:number[];scoreInput?:ScoreInput};
export type CloseReview={date:string;session:string;summary:string;coverageNote?:string;marketFlow?:string;emptyReason?:string;sectors:CloseSector[];sources:{title:string;url:string}[]};

// Only calendar labels and comparison inputs are bundled; narratives load on selection.
export const closeReviewIndex=manifest.reviews;
export const loadCloseReview=createReviewLoader(closeReviewIndex);
