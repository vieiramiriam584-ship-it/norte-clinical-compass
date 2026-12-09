import {cleanup,render,screen} from "@testing-library/react";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {afterEach,expect,it,vi} from "vitest";
import {RegulatoryLabel} from "@/components/substances/RegulatoryLabel";

afterEach(()=>{cleanup();vi.unstubAllGlobals();});
function show(route:string){
 const client=new QueryClient();
 return render(<QueryClientProvider client={client}><RegulatoryLabel name="Sertralina" route={route}/></QueryClientProvider>);
}
it("consulta a substância oral e apresenta os campos documentados",async()=>{
 const payload={results:[{set_id:"example",effective_time:"20260101",openfda:{generic_name:["SERTRALINE HYDROCHLORIDE"],route:["ORAL"]},adverse_reactions:["Example label text"]}]};
 const request=vi.fn().mockResolvedValue({ok:true,json:async()=>payload});
 vi.stubGlobal("fetch",request);show("Oral");
 expect(await screen.findByText("Example label text")).toBeInTheDocument();
 expect(request.mock.calls[0][0]).toContain("api.fda.gov/drug/label.json");
});
it("não consulta a bula oral em uma exposição intranasal",()=>{
 const request=vi.fn();vi.stubGlobal("fetch",request);show("Intranasal");
 expect(request).not.toHaveBeenCalled();
});
