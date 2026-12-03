import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listMyLoadRequests from "./tools/list-my-load-requests";
import listMyOffers from "./tools/list-my-offers";
import listMyContracts from "./tools/list-my-contracts";
import getLoadRequest from "./tools/get-load-request";
import createLoadRequest from "./tools/create-load-request";

// Direct Supabase host is required for the OAuth issuer — the .lovable.cloud
// proxy is rewritten on publish and mcp-js rejects it (RFC 8414 issuer mismatch).
const projectRef = import.meta.env.VITE_SUPABASE_PROJECT_ID ?? "project-ref-unset";

export default defineMcp({
  name: "ulax-mcp",
  title: "ulax",
  version: "0.1.0",
  instructions:
    "Tools for the ulax freight platform. Customers can list and create load requests (ilanlar); carriers can list their offers (teklifler); both parties can read their contracts (sözleşmeler). All calls run as the signed-in user with row-level security enforced.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [
    listMyLoadRequests,
    listMyOffers,
    listMyContracts,
    getLoadRequest,
    createLoadRequest,
  ],
});
