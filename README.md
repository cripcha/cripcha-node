# @cripcha/node

Server side check of [Cripcha](https://cripcha.crispy-medias.fr) tokens for Node.js 18+ (Express, Fastify, Next.js). No dependency.

```bash
npm install @cripcha/node
```

```js
import { verify, TOKEN_FIELD } from '@cripcha/node';

const result = await verify(req.body[TOKEN_FIELD], { secret: process.env.CRIPCHA_SECRET });
if (!result.success) { /* refuse the form */ }
```

Express:

```js
import { requireCripcha } from '@cripcha/node';
app.post('/contact', express.urlencoded({ extended: false }), requireCripcha({ secret: process.env.CRIPCHA_SECRET }), handler);
```

Next.js (server action):

```js
'use server';
import { verifyFormData } from '@cripcha/node';
export async function send(formData) {
  if (!(await verifyFormData(formData, { secret: process.env.CRIPCHA_SECRET })).success) return { error: 'cripcha' };
}
```

Fails closed, never throws for an API error. Test secrets: `cs_test_always_pass` / `cs_test_always_fail`.
