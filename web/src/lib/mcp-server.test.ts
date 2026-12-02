import { describe, expect, test } from "bun:test";
import { handleMcpJsonRpc, type CreateRecipeInput, type McpToolBackend } from "./mcp-server";

function createFakeBackend() {
  const created: CreateRecipeInput[] = [];
  const backend: McpToolBackend = {
    searchRecipes: async ({ query }) => [
      {
        id: "rec_1",
        title: query ? `Match for ${query}` : "Lemon Pasta",
        description: "Bright weeknight pasta",
        servings: 4,
        totalTimeMinutes: 25,
        tags: ["quick"],
      },
    ],
    getRecipe: async (id) =>
      id === "rec_1"
        ? {
            id: "rec_1",
            title: "Lemon Pasta",
            description: "Bright weeknight pasta",
            notes: "Save pasta water",
            servings: 4,
            totalTimeMinutes: 25,
            tags: ["quick"],
            imageUrl: null,
            ingredients: [{ name: "pasta", quantity: 400, unit: "g", notes: null, component: null }],
            steps: [{ position: 1, instruction: "Boil pasta.", component: null, durationMinutes: 10 }],
          }
        : null,
    createRecipe: async (input) => {
      created.push(input);
      return {
        id: "rec_new",
        title: input.title,
        description: input.description,
        notes: input.notes,
        servings: input.servings,
        totalTimeMinutes: input.totalTimeMinutes,
        tags: input.tags,
        imageUrl: input.imageUrl,
        ingredients: input.ingredients.map((i) => ({
          name: i.name,
          quantity: i.quantity,
          unit: i.unit,
          notes: i.notes,
          component: i.component,
        })),
        steps: input.steps.map((s) => ({
          position: s.position,
          instruction: s.instruction,
          component: s.component,
          durationMinutes: s.durationMinutes,
        })),
      };
    },
  };
  return { backend, created };
}

describe("Picknic MCP JSON-RPC server", () => {
  test("handles initialize and tools/list", async () => {
    const { backend } = createFakeBackend();
    const init = await handleMcpJsonRpc({ jsonrpc: "2.0", id: 1, method: "initialize" }, backend);
    expect(init?.result).toMatchObject({ serverInfo: { name: "picknic" } });

    const list = await handleMcpJsonRpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, backend);
    const tools = (list?.result as { tools: Array<{ name: string }> }).tools.map((t) => t.name);
    expect(tools).toEqual(["search_recipes", "get_recipe", "create_recipe"]);
  });

  test("creates a normalized recipe via create_recipe tool", async () => {
    const { backend, created } = createFakeBackend();
    const response = await handleMcpJsonRpc(
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "create_recipe",
          arguments: {
            title: "Mormor's Frikadeller",
            servings: 5,
            totalTimeMinutes: 35,
            notes: "Rest the mixture 15 minutes before frying.",
            ingredients: [{ name: "ground pork", quantity: 500, unit: "g" }],
            steps: [{ instruction: "Mix and pan-fry in butter." }],
          },
        },
      },
      backend,
    );

    expect(response?.error).toBeUndefined();
    expect(created).toHaveLength(1);
    expect(created[0]!.title).toBe("Mormor's Frikadeller");
    expect(created[0]!.servings).toBe(5);
    expect(created[0]!.ingredients[0]!.name).toBe("ground pork");
  });

  test("returns tool error on missing title without crashing", async () => {
    const { backend } = createFakeBackend();
    const response = await handleMcpJsonRpc(
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "create_recipe", arguments: { title: "   " } },
      },
      backend,
    );

    expect((response?.result as { isError?: boolean }).isError).toBe(true);
  });

  test("does not execute an id-less tool call", async () => {
    const { backend, created } = createFakeBackend();
    const response = await handleMcpJsonRpc({
      jsonrpc: "2.0",
      method: "tools/call",
      params: {
        name: "create_recipe",
        arguments: { title: "Lemon Pasta", ingredients: [{ name: "pasta" }], steps: [{ instruction: "Boil pasta." }] },
      },
    }, backend);

    expect(response).toBeNull();
    expect(created).toHaveLength(0);
  });
});
