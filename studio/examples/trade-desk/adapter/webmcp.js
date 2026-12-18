import { terms } from "./trade.js";

const result = (payload) => ({
  content: [{ type: "text", text: JSON.stringify(payload) }],
});
const failure = (reason) => result({ ok: false, reason });

export function register(manager) {
  const controller = new AbortController();
  const { signal } = controller;
  const cleanup = () => controller.abort();

  const withTerms = (action) => async (input) => {
    if (signal.aborted) return failure("Tool registration ended");

    let account;
    try {
      account = await terms();
    } catch {
      return failure("Account terms unavailable");
    }

    if (signal.aborted) return failure("Tool registration ended");
    if (account?.ok === false) {
      return failure(account.reason === "sign in" ? "sign in" : "Account terms unavailable");
    }

    const minimum = account?.minimum;
    if (!Number.isSafeInteger(minimum) || minimum <= 0) {
      return failure("Invalid account minimum");
    }
    return action(minimum, input);
  };

  try {
    manager.registerTool({
      name: "get_account_terms",
      description: "Read the current minimum RFQ quantity for the signed-in account.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: withTerms((minimum) => result({ ok: true, minimum })),
    }, { signal });

    manager.registerTool({
      name: "prepare_rfq",
      description: "Draft an RFQ quantity in the page without submitting it.",
      inputSchema: {
        type: "object",
        properties: { quantity: { type: "integer" } },
        required: ["quantity"],
        additionalProperties: false,
      },
      execute: withTerms((minimum, input) => {
        const quantity = input?.quantity;
        if (!Number.isSafeInteger(quantity)) return failure("Quantity must be a safe integer");
        if (quantity < minimum) return failure("Quantity is below the account minimum");

        const field = globalThis.document?.getElementById("qty");
        if (!field) return failure("RFQ quantity input unavailable");
        field.value = String(quantity);
        return result({ ok: true, minimum, quantity });
      }),
    }, { signal });
  } catch (error) {
    cleanup();
    throw error;
  }

  return cleanup;
}

const manager = [globalThis.document?.modelContext, globalThis.window?.toolManager]
  .find((candidate) => typeof candidate?.registerTool === "function");
if (manager) register(manager);
