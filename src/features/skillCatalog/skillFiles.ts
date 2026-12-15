export const MAX_CATALOG_FILES = 200;
export const MAX_CATALOG_IMPORT_BYTES = 20 * 1024 * 1024;

export interface CatalogFileUpload {
  id: string;
  skillId: string;
  path: string;
  mimeType: string;
  contentBase64: string;
}

export function isSafeSkillFilePath(path: string): boolean {
  return path.length > 0 && path.length <= 512 &&
    path.split('/').every((part) => part.length > 0 && part !== '.' && part !== '..' &&
      !/[<>:"|?*\\\u0000-\u001f\u007f]/.test(part) && !/[. ]$/.test(part));
}

