/** Category colors are independent of red/blue buy/sell direction colors. */
export const investorColors = Object.freeze({
  individual: '#d97706',
  foreign: '#0d9488',
  institution: '#8b5cf6',
  index: '#475569',
});

// Preserve the intraday chart's existing orange and index styling.
export const intradayInvestorColors = Object.freeze({
  ...investorColors,
  individual: '#df8250',
  changePct: '#173c32',
});
