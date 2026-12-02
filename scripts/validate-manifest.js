const fs = require('fs');
const path = require('path');

// Uses @forge/cli's bundled yaml + ajv + manifest-schema.json so validation works even before Node upgrade
const cliModules = 'C:\\Users\\Vaishnavi Srivastava\\AppData\\Roaming\\npm\\node_modules\\@forge\\cli\\node_modules';
const YAML = require(path.join(cliModules, 'yaml'));
const Ajv = require(path.join(cliModules, 'ajv'));

const schemaPath = path.join(cliModules, '@forge', 'manifest', 'out', 'schema', 'manifest-schema.json');
const manifestPath = path.join(__dirname, '..', 'manifest.yml');

const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
const manifest = YAML.parse(fs.readFileSync(manifestPath, 'utf8'));

const ajv = new Ajv({ allErrors: true, strict: false });
const validate = ajv.compile(schema);
const ok = validate(manifest);

if (ok) {
  console.log('PASS: manifest.yml strictly conforms to @forge/manifest@13.9.1 schema!');
} else {
  console.error('FAIL: manifest.yml validation errors:');
  for (const err of validate.errors.slice(0, 20)) {
    console.error(` - ${err.instancePath || '/'}: ${err.message}`, JSON.stringify(err.params));
  }
  process.exit(1);
}
