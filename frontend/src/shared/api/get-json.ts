export class HttpError extends Error {
  constructor(readonly status: number, path: string) {
    super(`Request to ${path} failed with status ${status}`);
  }
}

export async function getJson<T>(
  path: string,
  options: RequestInit,
  acceptedErrorStatuses: readonly number[] = [],
): Promise<T> {
  const response = await fetch(path, options);

  if (!response.ok && !acceptedErrorStatuses.includes(response.status)) {
    throw new HttpError(response.status, path);
  }

  return response.json();
}
