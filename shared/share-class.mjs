export const isPreferredStock=name=>typeof name==='string'&&/(?:우(?:[BC])?|우선주)$/.test(name.trim());
export const commonShareName=name=>String(name||'').trim().replace(/(?:\d*우(?:[BC])?|우선주)$/,'');
export const shareClass=name=>isPreferredStock(name)?'preferred':'common';
