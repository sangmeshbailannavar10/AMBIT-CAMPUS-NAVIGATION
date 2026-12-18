const readline = require('readline');
const bcrypt = require('bcryptjs');
const { getDb, saveDatabase } = require('../server/db');

async function setupAdmin() {
  console.log('=====================================================');
  console.log('   AMBIT Campus Navigator - Administrator Setup CLI  ');
  console.log('=====================================================\n');

  const db = getDb();
  if (!db.users) db.users = [];

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  const question = (query) => new Promise((resolve) => rl.question(query, resolve));

  const email = (await question('Enter Admin Email [default: admin@ambit.edu.in]: ')).trim() || 'admin@ambit.edu.in';
  const name = (await question('Enter Admin Name [default: AMBIT Campus Admin]: ')).trim() || 'AMBIT Campus Admin';
  const password = (await question('Enter Admin Password [default: Admin@AMBIT2026!]: ')).trim() || 'Admin@AMBIT2026!';

  if (password.length < 6) {
    console.error('Password must be at least 6 characters long.');
    rl.close();
    process.exit(1);
  }

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(password, salt);

  const existingIndex = db.users.findIndex(u => u.email.toLowerCase() === email.toLowerCase());

  if (existingIndex >= 0) {
    db.users[existingIndex].name = name;
    db.users[existingIndex].passwordHash = passwordHash;
    db.users[existingIndex].role = 'admin';
    db.users[existingIndex].updatedAt = new Date().toISOString();
    console.log(`\nUpdated existing user '${email}' to Administrator role.`);
  } else {
    db.users.push({
      id: 'usr-admin-' + Date.now(),
      name,
      email,
      passwordHash,
      role: 'admin',
      department: 'Campus Administration',
      createdAt: new Date().toISOString()
    });
    console.log(`\nCreated new Administrator account '${email}'.`);
  }

  saveDatabase();
  console.log('Setup successfully completed! You can now login at /login with this administrator account.\n');
  rl.close();
}

setupAdmin().catch(err => {
  console.error('Admin setup failed:', err);
  process.exit(1);
});
