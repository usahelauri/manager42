// Runs at the start of the Cloudflare page; the server still verifies every request.
export function primeMiniApp(win,fetchTasks){
 const fragment=new URLSearchParams(win.location.hash.slice(1));
 const launch=fragment.get('tgWebAppData');
 let early=null;
 if(launch&&launch.length<=8192)early=fetchTasks(launch).catch(()=>null);
 return (official)=>{
  const result=official&&official===launch?early:null;
  early=null; // Only the first signed list call may consume this request.
  return result;
 };
}
