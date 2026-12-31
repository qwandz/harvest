export const ACTIVITIES={retail:'Magazin sau casă de marcat',production:'Producție',online:'Vânzări online'};
// Which activity each trade tool belongs to.
export const TRADE_PAGES={'retail-tender-review':'retail','stock-recipes':'production','production-variance-evidence':'production','marketplace-settlements':'online','courier-settlements':'online'};
/** A firm leaves a tool's list only after someone said it does not have that activity. */
export const fits=(set,client,kind)=>!set?.[client]||!!set[client][kind];
