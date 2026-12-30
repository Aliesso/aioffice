const object = (properties, required = []) => ({ type: 'object', properties, required });
export const TOOLS = [
  { type: 'function', name: 'write_file', description: 'Create or overwrite a text file in the shared office folder. The user gets a download link in the chat. Use a descriptive file name with an extension.',
    parameters: object({ name: { type: 'string', description: 'File name with extension, no folders' }, content: { type: 'string', description: 'The complete file content' } }, ['name', 'content']) },
  { type: 'function', name: 'read_file', description: 'Read a text file from the shared office folder.', parameters: object({ name: { type: 'string' } }, ['name']) },
  { type: 'function', name: 'list_files', description: 'List the files in the shared office folder with their sizes.', parameters: object({}) },
];
/** Bir sorğuda göndərilə bilən tarixçənin ölçüsü (simvol). */
export const MAX_INPUT = 200_000;
