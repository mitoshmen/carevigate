/** Current booking statuses, not a cohort conversion or independently verified attendance. */
export function pilotMetrics(rows: {status:string;value:number}[]) {
 const states={requested:0,confirmed:0,completed:0,cancelled:0};
 for(const row of rows)if(Object.hasOwn(states,row.status))states[row.status as keyof typeof states]+=Math.max(0,Number(row.value)||0);
 const total=Object.values(states).reduce((sum,n)=>sum+n,0);
 const accepted=states.confirmed+states.completed;
 return {total,accepted,...states,acceptedShare:total?Math.round(1000*accepted/total)/10:null,completedShare:total?Math.round(1000*states.completed/total)/10:null,cancelledShare:total?Math.round(1000*states.cancelled/total)/10:null,period:'all_time',basis:'current_booking_status',generatedAt:new Date().toISOString()};
}
