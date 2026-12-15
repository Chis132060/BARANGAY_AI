import {makeHandler} from "./reader.ts";
import manifest from "./manifest.json" with {type:"json"};
Deno.serve(makeHandler(manifest,name=>Deno.env.get(name)));
