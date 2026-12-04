import fs from 'node:fs'
const A = '’' // apostrophe typographique

function edit(file, pairs) {
  let c = fs.readFileSync(file, 'utf8')
  let count = 0
  for (const [oldStr, newStr] of pairs) {
    if (!c.includes(oldStr)) { console.log(`  MISS:`, oldStr.slice(0, 70)); continue }
    c = c.replace(oldStr, newStr)
    count++
  }
  fs.writeFileSync(file, c)
  console.log(`${file}: ${count}/${pairs.length}`)
}

// ---------- MatchEditor ----------
edit('src/components/MatchEditor.vue', [
  [`if (!confirm('Supprimer définitivement cette rencontre ?')) return`,
   `if (!(await uiConfirm({ title: 'Supprimer cette rencontre ?', message: 'La rencontre et son résultat seront définitivement supprimés.', confirmLabel: 'Supprimer', danger: true }))) return`],
])
let me = fs.readFileSync('src/components/MatchEditor.vue', 'utf8')
if (!me.includes('uiConfirm }') && !me.includes('uiConfirm,')) {
  me = me.replace(/import \{([^}]*)\} from '\.\.\/store'/, (m, names) => names.includes('uiConfirm') ? m : `import {${names}, uiConfirm } from '../store'`)
  fs.writeFileSync('src/components/MatchEditor.vue', me)
}

// ---------- AdminDraws ----------
edit('src/views/admin/AdminDraws.vue', [
  [`if (game.value.draw_status === 'draft' && !confirm('Refaire le tirage ? Les poules et rencontres actuelles seront remplacées.')) return`,
   `if (game.value.draw_status === 'draft' && !(await uiConfirm({ title: 'Refaire le tirage ?', message: 'Les poules et rencontres actuelles seront remplacées.', confirmLabel: 'Refaire le tirage', danger: true }))) return`],
  [`if (status === 'published' && !confirm('Publier officiellement ce tirage ? Les poules et confrontations seront visibles publiquement.')) return`,
   `if (status === 'published' && !(await uiConfirm({ title: 'Publier officiellement ?', message: 'Les poules et confrontations seront visibles publiquement et les participants seront notifiés par e-mail.', confirmLabel: 'Publier' }))) return`],
  [`if (!ok && confirm('Certaines rencontres de poule ne sont pas terminées. Générer quand même la phase finale avec le classement actuel ?')) {`,
   `if (!ok && (await uiConfirm({ title: 'Rencontres inachevées', message: 'Certaines rencontres de poule ne sont pas terminées. Générer quand même la phase finale avec le classement actuel ?', confirmLabel: 'Générer quand même' }))) {`],
  [`if (!confirm('Réinitialiser complètement le tirage ? Poules, rencontres et résultats de cette discipline seront supprimés.')) return`,
   `if (!(await uiConfirm({ title: 'Réinitialiser le tirage ?', message: 'Poules, rencontres et résultats de cette discipline seront définitivement supprimés.', confirmLabel: 'Tout réinitialiser', danger: true }))) return`],
  [`function setStatus(status) {`, `async function setStatus(status) {`],
])
let ad = fs.readFileSync('src/views/admin/AdminDraws.vue', 'utf8')
ad = ad.replace(/import \{([^}]*)\} from '\.\.\/\.\.\/store'/, (m, names) => names.includes('uiConfirm') ? m : `import {${names}, uiConfirm } from '../../store'`)
fs.writeFileSync('src/views/admin/AdminDraws.vue', ad)

// ---------- AdminEmails ----------
edit('src/views/admin/AdminEmails.vue', [
  [`if (!confirm('Envoyer ce message à TOUS les participants ?')) return`,
   `if (!(await uiConfirm({ title: 'Diffusion générale', message: 'Ce message sera envoyé par e-mail à TOUS les participants inscrits.', confirmLabel: 'Diffuser à tous' }))) return`],
])
let ae = fs.readFileSync('src/views/admin/AdminEmails.vue', 'utf8')
ae = ae.replace(/import \{([^}]*)\} from '\.\.\/\.\.\/store'/, (m, names) => names.includes('uiConfirm') ? m : `import {${names}, uiConfirm } from '../../store'`)
fs.writeFileSync('src/views/admin/AdminEmails.vue', ae)

// ---------- AdminGames ----------
edit('src/views/admin/AdminGames.vue', [
  [`if (!confirm(\`Supprimer « \${g.name} » ? Les inscriptions à ce jeu, ses poules et ses rencontres seront définitivement supprimées.\`)) return`,
   `if (!(await uiConfirm({ title: \`Supprimer « \${g.name} » ?\`, message: 'Les inscriptions à ce jeu, ses poules et ses rencontres seront définitivement supprimées.', confirmLabel: 'Supprimer ce jeu', danger: true }))) return`],
])
let ag = fs.readFileSync('src/views/admin/AdminGames.vue', 'utf8')
ag = ag.replace(/import \{([^}]*)\} from '\.\.\/\.\.\/store'/, (m, names) => names.includes('uiConfirm') ? m : `import {${names}, uiConfirm } from '../../store'`)
fs.writeFileSync('src/views/admin/AdminGames.vue', ag)

// ---------- AdminNotifications ----------
edit('src/views/admin/AdminNotifications.vue', [
  [`if (!confirm('Supprimer cette notification ?')) return`,
   `if (!(await uiConfirm({ title: 'Supprimer cette notification ?', message: 'Elle ne sera plus visible par les participants.', confirmLabel: 'Supprimer', danger: true }))) return`],
])
let an = fs.readFileSync('src/views/admin/AdminNotifications.vue', 'utf8')
an = an.replace(/import \{([^}]*)\} from '\.\.\/\.\.\/store'/, (m, names) => names.includes('uiConfirm') ? m : `import {${names}, uiConfirm } from '../../store'`)
fs.writeFileSync('src/views/admin/AdminNotifications.vue', an)

// ---------- AdminParticipants ----------
edit('src/views/admin/AdminParticipants.vue', [
  [`if (!confirm(\`Supprimer définitivement l'inscription de \${p.first_name} \${p.last_name} ? Cette action est irréversible.\`)) return`,
   `if (!(await uiConfirm({ title: 'Supprimer cette inscription ?', message: \`L${A}inscription de \${p.first_name} \${p.last_name} sera définitivement supprimée. Cette action est irréversible.\`, confirmLabel: 'Supprimer', danger: true }))) return`],
])
let ap = fs.readFileSync('src/views/admin/AdminParticipants.vue', 'utf8')
ap = ap.replace(/import \{([^}]*)\} from '\.\.\/\.\.\/store'/, (m, names) => names.includes('uiConfirm') ? m : `import {${names}, uiConfirm } from '../../store'`)
fs.writeFileSync('src/views/admin/AdminParticipants.vue', ap)
console.log('--- batch 2 terminé')
