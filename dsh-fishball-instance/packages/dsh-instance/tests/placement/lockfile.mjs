/** A pnpm lockfile (version 9) of a profile with `dependencies`, name → specifier: the part a start reads. */
export const lockfileOf = (dependencies) => [
  "lockfileVersion: '9.0'", '', 'importers:', '', '  .:', '    dependencies:',
  ...Object.entries(dependencies).flatMap(([name, specifier]) => ['      ' + name + ':', '        specifier: ' + specifier, '        version: ' + specifier]), '',
].join('\n')
