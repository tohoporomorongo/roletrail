// Proves to the AI service that a request comes from this API.
export function serviceHeaders(): Record<string, string> {
  const token = process.env.AI_SERVICE_TOKEN;

  return token ? { Authorization: "Bearer " + token } : {};
}
