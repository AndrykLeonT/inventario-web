import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { ARGON2_OPTIONS } from './auth.constants.js';

// The only place that knows the algorithm and the parameters of the passwords (HT-04.1). The result is a
// self-describing string ("$argon2id$v=19$m=19456,t=2,p=1$salt$hash"), so the parameters can be raised later
// and old hashes keep verifying. A password is never stored, logged or returned: only its hash exists.
@Injectable()
export class PasswordService {
  /** The hash to store in `usuario.contrasena_hash`. Every call gives a different one (random salt). */
  hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  /** true if `password` is the one that produced `storedHash`. A damaged or foreign hash is just `false`. */
  async verify(storedHash: string, password: string): Promise<boolean> {
    try {
      return await verify(storedHash, password);
    } catch {
      return false;
    }
  }
}
