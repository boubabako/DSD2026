import fs from 'node:fs'

function edit(file, pairs, importFix) {
  let c = fs.readFileSync(file, 'utf8')
  let count = 0
  for (const [oldStr, newStr] of pairs) {
    if (!c.includes(oldStr)) { console.log(`  MISS dans ${file}:`, oldStr.slice(0, 60)); continue }
    c = c.replace(oldStr, newStr)
    count++
  }
  if (importFix && !c.includes('uiConfirm')) {
    console.log(`  import manquant dans ${file}`)
  } else if (importFix) {
    c = importFix(c)
  }
  fs.writeFileSync(file, c)
  console.log(`${file}: ${count}/${pairs.length} remplacés`)
}

// ---------- ParticipantSpaceView ----------
edit('src/views/ParticipantSpaceView.vue', [
  [`if (!confirm('Déclarer forfait pour TOUTES vos disciplines ?\\n\\nToutes vos rencontres restantes seront perdues. Votre compte reste actif et vous conservez l\\'accès au suivi des compétitions.')) return`,
   `if (!(await uiConfirm({ title: 'Forfait pour toutes les disciplines ?', message: 'Toutes vos rencontres restantes seront perdues.\\n\\nVotre compte reste actif et vous conservez l\\'accès au suivi des compétitions.', confirmLabel: 'Déclarer forfait partout', danger: true }))) return`],
  [`if (!confirm(\`Déclarer forfait pour \${g.name} ?\\n\\nVos rencontres restantes seront perdues, mais votre compte et vos autres disciplines ne sont pas affectés.\${g.draw_started ? '\\n\\nAttention : le tirage a eu lieu, ce forfait est définitif.' : ''}\`)) return`,
   `if (!(await uiConfirm({ title: \`Forfait pour \${g.name} ?\`, message: \`Vos rencontres restantes seront perdues, mais votre compte et vos autres disciplines ne sont pas affectés.\${g.draw_started ? '\\n\\nAttention : le tirage a eu lieu, ce forfait est définitif.' : ''}\`, confirmLabel: 'Déclarer forfait', danger: true }))) return`],
  [`if (!confirm('Supprimer définitivement votre compte participant ?\\n\\nCela met fin à votre participation à toutes les compétitions. Vous pourrez vous réinscrire plus tard avec la même adresse e-mail tant que les inscriptions sont ouvertes.')) return`,
   `if (!(await uiConfirm({ title: 'Supprimer votre compte ?', message: 'Cela met fin à votre participation à toutes les compétitions.\\n\\nVous pourrez vous réinscrire plus tard avec la même adresse e-mail tant que les inscriptions sont ouvertes.', confirmLabel: 'Supprimer mon compte', danger: true }))) return`],
  [`if (!confirm('Confirmez-vous vraiment la suppression ? Cette action est immédiate.')) return`,
   `if (!(await uiConfirm({ title: 'Dernière confirmation', message: 'Cette action est immédiate et définitive. Vraiment supprimer ?', confirmLabel: 'Oui, supprimer', danger: true }))) return`],
], (c) => c.replace(/import \{([^}]*)\} from '\.\.\/store'/, (m, names) => names.includes('uiConfirm') ? m : `import {${names}, uiConfirm } from '../store'`))

// ---------- TeamManager ----------
edit('src/components/TeamManager.vue', [
  [`if (!confirm('Quitter ton équipe actuelle ? Ton coéquipier se retrouvera sans équipe.')) return`,
   `if (!(await uiConfirm({ title: 'Quitter ton équipe ?', message: 'Ton coéquipier se retrouvera sans équipe. Tu pourras ensuite en former une nouvelle.', confirmLabel: 'Quitter l\\'équipe', danger: true }))) return`],
], (c) => c.replace(/import \{([^}]*)\} from '\.\.\/store'/, (m, names) => names.includes('uiConfirm') ? m : `import {${names}, uiConfirm } from '../store'`))

// ---------- CodDraft ----------
edit('src/components/CodDraft.vue', [
  [`if (!confirm(\`Choisir \${p.name} comme coéquipier ?\`)) return`,
   `if (!(await uiConfirm({ title: 'Confirmer ton choix', message: \`\${p.name} rejoindra ton équipe pour la compétition.\`, confirmLabel: 'Choisir ce joueur' }))) return`],
], (c) => c.replace(/import \{([^}]*)\} from '\.\.\/store'/, (m, names) => names.includes('uiConfirm') ? m : `import {${names}, uiConfirm } from '../store'`))

// ---------- CodAdmin ----------
edit('src/components/CodAdmin.vue', [
  [`if (!confirm('Réinitialiser le classement, la draft et les équipes ?')) return`,
   `if (!(await uiConfirm({ title: 'Réinitialiser la draft ?', message: 'Le classement du dispatching, tous les choix effectués et les équipes formées seront supprimés.', confirmLabel: 'Tout réinitialiser', danger: true }))) return`],
], (c) => c.replace(/import \{([^}]*)\} from '\.\.\/store'/, (m, names) => names.includes('uiConfirm') ? m : `import {${names}, uiConfirm } from '../store'`))
console.log('--- batch 1 terminé')
