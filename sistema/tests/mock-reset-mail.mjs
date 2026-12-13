import { writeFile } from "node:fs/promises";

const fetchOriginal = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.hostname === "login.microsoftonline.com") return Response.json({ access_token: "test-token" });
  if (url.hostname === "graph.microsoft.com") {
    const data = JSON.parse(init.body);
    await writeFile(process.env.DATA_FILE + ".reset-mail", JSON.stringify(data.message));
    return new Response(null, { status: 202 });
  }
  return fetchOriginal(input, init);
};
