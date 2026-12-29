import fs from 'node:fs';
import path from 'node:path';

describe('login web Link styles', () => {
  it('does not forward an array style to the DOM anchor rendered by Link asChild', () => {
    const source = fs.readFileSync(
      path.join(__dirname, '../../app/(auth)/login.tsx'),
      'utf8',
    );
    const forgotPasswordLink = source.match(
      /<Link href="\/forgot-password" asChild>([\s\S]*?)<\/Link>/,
    )?.[1];

    expect(forgotPasswordLink).toBeDefined();
    expect(forgotPasswordLink).not.toMatch(/style=\{\s*\[/);
  });
});
