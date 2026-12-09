import { expect, it, vi } from "vitest";
import { registerVaultAccessCommands } from "../client/vault-commands";
it("routes only a named non-secret request to a registered screen",()=>{
 const commands:any[]=[];registerVaultAccessCommands({addSlashCommand:(value:any)=>commands.push(value)} as any);
 const openScreen=vi.fn();
 commands[0].onSubmit({openScreen});expect(openScreen).toHaveBeenCalledWith({screenId:"env-catalog"});
 const request={name:"EXAMPLE_KEY",kind:"secret",purpose:"Connect synthetic service"};
 commands[1].onSubmit({args:JSON.stringify(request),openScreen});
 expect(openScreen).toHaveBeenLastCalledWith({screenId:"env-catalog",params:{...request,requestId:expect.any(String)}});
 const firstId = openScreen.mock.lastCall?.[0].params.requestId;
 commands[1].onSubmit({args:JSON.stringify(request),openScreen});
 expect(openScreen.mock.lastCall?.[0].params.requestId).not.toBe(firstId);
 expect(()=>commands[1].onSubmit({args:JSON.stringify({...request,value:"synthetic-value"}),openScreen})).toThrow("Never put credential values");
 expect(()=>commands[1].onSubmit({args:JSON.stringify({...request,purpose:" "}),openScreen})).toThrow();
});
