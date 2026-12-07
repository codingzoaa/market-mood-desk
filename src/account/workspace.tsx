import PasskeyGate from './passkey-gate.tsx';
import React from 'react';
import BrokerPanels from './broker-panels.tsx';
export const ACCOUNT_API_ORIGIN='https://market-note-account.kby0991.workers.dev';
export default function AccountWorkspace({broker}:{broker?:'lossguard'|'toss'}){return <div className="account-workspace"><PasskeyGate apiBase={ACCOUNT_API_ORIGIN}><BrokerPanels apiBase={ACCOUNT_API_ORIGIN} focusBroker={broker}/></PasskeyGate></div>;}
