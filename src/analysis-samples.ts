import { eligibleStocks, type Snapshot } from './market';
import { isPreferredStock } from '../shared/share-class.mjs';
export function analysisSamples(snapshots: Snapshot[]) {
  return snapshots.map((s) => ({
    ...s,
    stocks: eligibleStocks(s.stocks, s.etfs).filter(
      (x) => x.shareClass !== 'preferred' && !isPreferredStock(x.name),
    ),
  }));
}
