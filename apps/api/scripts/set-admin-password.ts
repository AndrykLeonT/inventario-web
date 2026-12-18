// Defines the password of an administrator straight in the database (HT-18, D-105). For the first installation
// and for when no administrator can sign in. It is not a route of the application: it needs a shell.
//
//   pnpm db:admin-password                      first administrator (id 1), in development
//   pnpm db:admin-password --usuario maria      another administrator
//   docker compose exec api node scripts/set-admin-password.ts [--usuario maria]      in the containers
//   printf '%s\n' "$PASSWORD" | docker compose exec -T api node scripts/set-admin-password.ts      no terminal
//
// The password is asked for (hidden) and confirmed; without a terminal it is the first line of the standard
// input. It is never an argument. The account must change it at the next sign in, is activated and unlocked, and
// its open sessions are closed. It only recovers administrators.
//
// Variable: DATABASE_URL (app_api; from the .env at the repository root in development).
import { parseCliArgs, readAppUrl, setAdminPassword } from './lib/admin-password.ts';
import { promptHidden, readFirstLine } from './lib/prompt.ts';

const HELP = `Defines the password of an administrator (it must be changed at the next sign in).

Usage: set-admin-password [--usuario <name>]

  --usuario <name>   administrator to recover; without it, the first administrator (id 1)

The password is asked for (hidden) or, without a terminal, read from the first line of the standard input.`;

async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) {
    const password = await readFirstLine(process.stdin);
    if (password === '') throw new Error('No password on the standard input.');
    return password;
  }
  const first = await promptHidden('New password: ');
  const second = await promptHidden('Repeat the password: ');
  if (first !== second) throw new Error('The two passwords are not the same.');
  return first;
}

try {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
  } else {
    const url = readAppUrl();
    const admin = await setAdminPassword(url, {
      usuario: args.usuario,
      contrasena: await readPassword(),
    });
    console.log(
      `Password set for "${admin.usuario}" (${admin.nombreCompleto}). ` +
        'It must be changed at the next sign in; its other sessions were closed.',
    );
  }
} catch (error) {
  console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
