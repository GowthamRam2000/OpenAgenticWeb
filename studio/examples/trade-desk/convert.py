"""Bounded Codex job for the approved Trade Desk source only."""
from pathlib import Path
import sys
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parents[2]/'benchmark/sol'))
import run
job=int(sys.argv[1])
if run.digest(run.ROOT.parent/'fixtures/portal') != '36784d66e189168f0ef7e6a7d02ae03eabdbdd2adc62ec64ee2393f7e9675c7c':
    raise SystemExit('Source differs from the approved synthetic portal')
run.TASKS['portal']=''
run.BASE="""Work on this existing synthetic enterprise portal. Inspect source/index.html, source/trade.js and source/server.mjs. Do not change source, install dependencies, invoke other agents or access network. Only write output/webmcp.js and output/capabilities.json. Do not copy source files. We will mount your ES module after trade.js. Produce a concise production-quality WebMCP adapter using the existing terms export from ./trade.js (HTML page already loads it). Export function register(manager) that registers exactly get_account_terms (no arguments) and prepare_rfq ({quantity:integer}) with manager.registerTool using AbortController signal options. Return a cleanup function. End the module with an exact separate line starting const manager = document.modelContext ?? window.toolManager; followed by conditional registration. Our packager will strip everything from that line and route registration through the upstream runtime. Define all functions before that line. No other top-level effects. Both operations require fresh signed-in terms via terms(); reject missing or invalid minimum, invalid or below-minimum quantities, never submit or login. Only draft may update #qty, using the same input as the page. Return WebMCP content text containing JSON {ok:true,minimum,quantity?} or {ok:false,reason}. No remote calls apart from terms, no logging or model. Add capabilities.json as array of exactly four objects {name,source} with names get_account_terms,prepare_rfq,submit_rfq,login and source strings specifying actual file:line evidence. No unrelated files. Keep the final response short."""
run.run('portal',job)
