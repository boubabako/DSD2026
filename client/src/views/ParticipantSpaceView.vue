<template>
  <section class="relative py-10 sm:py-14">
    <div class="blob -left-40 top-0 h-96 w-96 bg-lime/40" />
    <div class="blob -right-40 top-64 h-96 w-96 bg-flame/20" />

    <div class="container-x relative">
      <div v-if="loading" class="card animate-pulse py-16 text-center text-forest/50">Chargement de votre espace…</div>

      <template v-else-if="data">
        <!-- Écran bloquant : le mot de passe temporaire doit être changé avant tout accès -->
        <div v-if="data.mustChangePassword" class="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-forest/95 p-4 backdrop-blur">
          <form class="card w-full max-w-md animate-pop border-2 border-lime" @submit.prevent="submitForcedPassword">
            <div class="text-center">
              <span class="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-flame text-white">
                <svg class="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
              </span>
              <h2 class="mt-4 font-display text-2xl font-extrabold">Choisissez votre nouveau mot de passe</h2>
              <p class="mt-2 text-sm text-forest/60">
                Vous vous êtes connecté avec un mot de passe temporaire. Pour la sécurité de votre compte,
                vous devez obligatoirement en choisir un nouveau avant d'accéder à votre espace.
              </p>
            </div>
            <div class="mt-6 space-y-4">
              <div>
                <label class="label" for="fp-current">Mot de passe temporaire</label>
                <PasswordInput id="fp-current" v-model="fp.current" required autocomplete="current-password" />
              </div>
              <div>
                <label class="label" for="fp-next">Nouveau mot de passe <span class="font-normal text-forest/40">(8 caractères minimum)</span></label>
                <PasswordInput id="fp-next" v-model="fp.next" required autocomplete="new-password" />
              </div>
              <div>
                <label class="label" for="fp-confirm">Confirmez le nouveau mot de passe</label>
                <PasswordInput id="fp-confirm" v-model="fp.confirm" required autocomplete="new-password" />
              </div>
            </div>
            <p v-if="fp.error" class="mt-4 animate-pop rounded-xl bg-flame-100 px-4 py-3 text-sm font-semibold text-flame-600" role="alert">{{ fp.error }}</p>
            <button class="btn-flame mt-6 w-full py-4" :disabled="fp.loading">{{ fp.loading ? 'Enregistrement…' : 'Valider mon nouveau mot de passe' }}</button>
          </form>
        </div>

        <!-- En-tête -->
        <div class="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div class="animate-pop">
            <span class="eyebrow">Espace participant</span>
            <h1 class="section-title mt-3">Bonjour {{ data.participant.first_name }} !</h1>
            <p class="mt-2 text-forest/60">Voici votre parcours dans les compétitions TORONTO 2026.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <RouterLink to="/espace/modifier" class="btn-ghost btn-sm">Modifier mon inscription</RouterLink>
            <RouterLink to="/programme" class="btn-dark btn-sm">Programme complet</RouterLink>
            <button class="btn-ghost btn-sm" @click="logout">Déconnexion</button>
          </div>
        </div>

        <!-- Dates clés -->
        <div class="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div :class="['flex items-center gap-4 rounded-2xl border-2 p-4 animate-pop', data.state.open ? 'border-flame/40 bg-flame-100/40' : 'border-forest/10 bg-mint']">
            <span class="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-flame text-white">
              <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
            </span>
            <div>
              <p class="text-xs font-bold uppercase tracking-widest text-flame">Date limite d’inscription</p>
              <p class="font-display text-lg font-extrabold leading-tight">{{ deadlineLabel }}</p>
              <p class="text-xs text-forest/50">{{ data.state.open ? 'Modifications possibles jusqu’à cette date' : 'Inscriptions et modifications closes' }}</p>
            </div>
          </div>
          <div class="flex items-center gap-4 rounded-2xl border-2 border-lime bg-lime/20 p-4 animate-pop" style="animation-delay: 80ms">
            <span class="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-forest text-lime">
              <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M8 2v4M16 2v4M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" /></svg>
            </span>
            <div>
              <p class="text-xs font-bold uppercase tracking-widest text-forest">Début des compétitions</p>
              <p class="font-display text-lg font-extrabold leading-tight">{{ startLabel }}</p>
              <p class="text-xs text-forest/50">Préparez-vous à entrer en jeu !</p>
            </div>
          </div>
        </div>

        <!-- Statistiques globales -->
        <div class="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div v-for="(s, i) in statCards" :key="s.label" class="card animate-pop !p-4 text-center" :style="{ animationDelay: `${i * 70}ms` }">
            <p :class="['font-display text-3xl font-extrabold', s.color]"><AnimatedNumber :value="s.value" /></p>
            <p class="mt-1 text-xs font-semibold uppercase tracking-wide text-forest/50">{{ s.label }}</p>
          </div>
        </div>

        <!-- Prochaine rencontre mise en avant -->
        <div v-if="nextMatch" class="relative mt-8 overflow-hidden rounded-[2rem] bg-forest p-6 text-white animate-pop sm:p-8">
          <div class="pointer-events-none absolute -right-16 -top-16 h-56 w-56 animate-spin-slow rounded-full border-[30px] border-lime/10" />
          <p class="relative text-xs font-bold uppercase tracking-widest text-lime">Votre prochaine rencontre</p>
          <div class="relative mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p class="font-display text-2xl font-extrabold sm:text-3xl">
                <template v-if="nextMatch.is_table">{{ nextMatch.label }} <span class="text-lime">avec</span> {{ nextMatch.opponents?.length ? nextMatch.opponents.join(', ') : 'colistiers à déterminer' }}</template>
                <template v-else>vous <span class="text-lime">vs</span> {{ nextMatch.opponent?.name || 'adversaire à déterminer' }}</template>
              </p>
              <p class="mt-1 flex flex-wrap items-center gap-2 text-sm text-white/70">
                <span class="chip bg-white/10 py-1 text-lime"><GameIcon :name="nextMatch.game_icon" cls="h-4 w-4" />{{ nextMatch.game_name }}</span>
                <span v-if="nextMatch.pool_name">{{ nextMatch.pool_name }}</span>
                <span v-if="nextMatch.phase_name">· {{ nextMatch.phase_name }}</span>
              </p>
            </div>
            <div class="text-left sm:text-right">
              <p v-if="nextMatch.scheduled_at" class="font-display text-xl font-extrabold text-lime">{{ formatDateTime(nextMatch.scheduled_at) }}</p>
              <p v-else class="text-sm font-semibold text-white/60">Horaire à venir</p>
              <p v-if="nextMatch.location" class="text-sm text-white/70">{{ nextMatch.location }}</p>
            </div>
          </div>
        </div>

        <!-- Fiches par jeu -->
        <div class="mt-10 space-y-6">
          <h2 class="font-display text-2xl font-extrabold">Mes compétitions <span class="text-sm font-semibold text-forest/40">({{ data.games.length }})</span></h2>

          <div v-if="!data.games.length" class="card text-center text-forest/50">
            Vous n’êtes inscrit à aucune discipline. <RouterLink to="/inscription" class="font-bold text-flame">Inscrivez-vous !</RouterLink>
          </div>

          <article v-for="(g, gi) in data.games" :key="g.id" class="card animate-pop overflow-hidden !p-0" :style="{ animationDelay: `${gi * 90}ms` }">
            <!-- Bandeau du jeu -->
            <div class="flex flex-col gap-4 border-b border-forest/10 bg-mint p-5 sm:flex-row sm:items-center sm:justify-between">
              <div class="flex items-center gap-4">
                <span class="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-forest text-lime"><GameIcon :name="g.icon" cls="h-7 w-7" /></span>
                <div>
                  <h3 class="font-display text-xl font-extrabold">{{ g.name }}</h3>
                  <p class="text-xs text-forest/50">{{ g.format_label }}</p>
                </div>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <span :class="['chip px-3 py-1.5 text-xs font-bold', situationOf(g).cls]">{{ situationOf(g).label }}</span>
                <RouterLink v-if="g.published" :to="`/competitions/${g.slug}`" class="btn-ghost btn-sm">Détails publics</RouterLink>
                <button v-if="!g.forfeited && canForfeit" class="btn-danger btn-sm" :disabled="forfeitLoading" @click="forfeit(g)">Déclarer forfait</button>
                <button v-if="g.forfeited && !g.draw_started" class="btn-ghost btn-sm" :disabled="forfeitLoading" @click="cancelForfeit(g)">Annuler le forfait</button>
              </div>
            </div>

            <div class="p-5">
              <!-- Bandeau forfait -->
              <div v-if="g.forfeited" class="mb-4 flex items-center gap-3 rounded-2xl border-2 border-red-200 bg-red-50 p-4 text-sm text-red-700 animate-pop">
                <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 15V4a1 1 0 0 1 1-1h11l-2 4 2 4H5" /><path d="M4 15v6" /></svg>
                <span><strong>Vous êtes forfait</strong> sur cette discipline. Vos rencontres restantes sont perdues et votre compte ainsi que vos autres disciplines ne sont pas affectés.</span>
              </div>
              <!-- Bandeau éjection -->
              <div v-else-if="g.ejected" class="mb-4 flex items-center gap-3 rounded-2xl border-2 border-flame/40 bg-flame-100/60 p-4 text-sm text-flame-600 animate-pop">
                <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 9v4M12 17h.01M10.3 3.9 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
                <span><strong>Non retenu au tirage.</strong> Le nombre d'inscrits dépassait la capacité du format — les derniers inscrits n'ont pas pu être retenus. Vous pouvez suivre la compétition en spectateur.</span>
              </div>
              <!-- Gestion d'équipe babifoot / draft CoD -->
              <TeamManager v-if="g.game_mode === 'duo' && !g.forfeited && !g.ejected" :game-id="g.id" :registration-open="data.state.open" class="mb-4" />
              <CodDraft v-if="g.game_mode === 'teams' && !g.forfeited && !g.ejected" :game-id="g.id" class="mb-4" />
              <!-- Tirage non publié -->
              <div v-if="!g.published" class="flex items-center gap-3 rounded-2xl bg-mint p-4 text-sm text-forest/60">
                <span class="flex gap-1">
                  <span v-for="i in 3" :key="i" class="h-2 w-2 animate-bounce rounded-full bg-forest/40" :style="{ animationDelay: `${i * 0.15}s` }" />
                </span>
                Le tirage au sort n’est pas encore publié. Vos adversaires, poules et horaires apparaîtront ici.
              </div>

              <template v-else>
                <!-- Progression globale du jeu -->
                <div class="mb-5">
                  <div class="flex items-center justify-between text-xs font-semibold text-forest/50">
                    <span>Avancement de la compétition</span>
                    <span>{{ g.progress.done }}/{{ g.progress.total }} rencontres jouées</span>
                  </div>
                  <div class="mt-1.5 h-2.5 overflow-hidden rounded-full bg-mint">
                    <div class="h-full rounded-full bg-gradient-to-r from-lime to-flame transition-all duration-1000" :style="{ width: `${g.progress.total ? (g.progress.done / g.progress.total) * 100 : 0}%` }" />
                  </div>
                </div>

                <!-- Arbre de la compétition — lecture seule, informatif -->
                <div class="mb-5 overflow-hidden rounded-2xl border-2 border-forest/10">
                  <button type="button" class="flex w-full items-center justify-between bg-forest/5 px-4 py-3 text-sm font-extrabold text-forest transition hover:bg-forest/10" @click="toggleTree(g.id)">
                    <span class="flex items-center gap-2">
                      <svg class="h-4 w-4 text-flame" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 5h6v4H3zM3 15h6v4H3zM15 10h6v4h-6zM9 7h3v10H9M12 12h3"/></svg>
                      Arbre de la compétition
                    </span>
                    <span class="text-xs font-bold text-forest/50">{{ treeOpen.has(g.id) ? 'Masquer ▲' : 'Afficher ▼' }}</span>
                  </button>
                  <div v-if="treeOpen.has(g.id)" class="border-t border-forest/10 bg-white p-3 animate-pop">
                    <p class="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-forest/40">
                      <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                      Lecture seule — seuls les organisateurs saisissent les résultats
                    </p>
                    <GameTree :slug="g.slug" />
                  </div>
                </div>

                <!-- Podium si terminé -->
                <div v-if="g.podium" class="mb-5 flex flex-wrap items-center gap-3 rounded-2xl bg-lime/40 p-4 text-sm">
                  <GameIcon name="trophy" cls="h-6 w-6 text-flame" />
                  <span><strong>1<sup>er</sup> :</strong> {{ g.podium.first }}</span>
                  <span v-if="g.podium.second" class="text-forest/60"><strong>2<sup>e</sup> :</strong> {{ g.podium.second }}</span>
                </div>

                <div class="grid gap-5 lg:grid-cols-2">
                  <!-- Ma poule / mon classement -->
                  <div v-if="g.pool">
                    <h4 class="flex items-center justify-between font-display font-extrabold">
                      {{ g.pool.name }}
                      <span :class="['chip px-2.5 py-1 text-xs', g.pool.qualified ? 'bg-lime text-forest' : 'bg-mint text-forest/60']">
                        {{ g.pool.rank }}<sup>e</sup>/{{ g.pool.size }} · {{ g.pool.points }} pts
                      </span>
                    </h4>
                    <div class="mt-3 overflow-x-auto scrollbar-thin">
                      <table class="table-x min-w-[380px] text-sm">
                        <thead><tr><th>#</th><th>Participant</th><th class="text-center">J</th><th class="text-center">Pts</th></tr></thead>
                        <tbody>
                          <tr v-for="s in g.pool.standings" :key="s.rank" :class="s.me ? 'bg-lime/30 font-bold' : ''">
                            <td class="!py-1.5">{{ s.rank }}</td>
                            <td class="!py-1.5">{{ s.name }} <span v-if="s.me" class="chip bg-forest px-1.5 py-0.5 text-[10px] text-lime">vous</span></td>
                            <td class="!py-1.5 text-center">{{ s.played }}</td>
                            <td class="!py-1.5 text-center font-bold">{{ s.points }}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                    <p v-if="g.pool.qualified" class="mt-2 text-xs font-semibold text-forest">Qualifié pour la phase finale !</p>
                  </div>

                  <!-- Mes rencontres : historique animé -->
                  <div :class="g.pool ? '' : 'lg:col-span-2'">
                    <!-- format tables : mes tables avec dates, colistiers et rangs -->
                    <template v-if="g.tables?.length">
                      <h4 class="font-display font-extrabold">Mes tables <span class="text-xs font-semibold text-forest/40">({{ g.tables.length }})</span></h4>
                      <div class="mt-4 space-y-3">
                        <div v-for="(t, ti) in g.tables" :key="t.id" class="animate-pop rounded-2xl border-2 bg-white p-4" :class="t.status === 'finished' ? 'border-forest/15' : 'border-lime/60'" :style="{ animationDelay: `${ti * 90}ms` }">
                          <div class="flex flex-wrap items-center justify-between gap-2">
                            <span class="text-xs font-bold uppercase tracking-wide text-forest/50">{{ t.label }}</span>
                            <span v-if="t.scheduled_at" class="flex items-center gap-1 text-xs font-bold text-flame">
                              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
                              {{ formatDateTime(t.scheduled_at) }}
                            </span>
                            <span v-else class="text-xs italic text-forest/40">horaire à venir</span>
                          </div>
                          <div class="mt-2 flex flex-wrap gap-1.5">
                            <span v-for="p in t.players" :key="p.name" :class="['rounded-full px-2.5 py-1 text-xs font-semibold', p.me ? 'bg-forest text-lime ring-2 ring-lime' : p.rank === 1 || p.rank === 2 ? 'bg-lime/30 text-forest' : 'bg-mint text-forest/70']">
                              <span v-if="p.rank" class="mr-0.5 font-extrabold text-flame">{{ p.rank }}.</span>{{ p.me ? 'VOUS' : p.name }}
                            </span>
                          </div>
                          <p v-if="t.status === 'finished' && t.my_rank" class="mt-2 text-xs font-bold" :class="t.my_rank <= 2 ? 'text-forest' : 'text-red-500'">
                            {{ t.my_rank <= 2 ? `✓ Qualifié (${t.my_rank}${t.my_rank === 1 ? 'er' : 'e'}) — les 2 premiers avancent` : `Éliminé (${t.my_rank}e) — seuls les 2 premiers avancent` }}
                          </p>
                          <p v-else-if="t.status !== 'finished'" class="mt-2 text-xs font-semibold text-forest/40">les 2 premiers de la table avancent au tour suivant</p>
                        </div>
                      </div>
                    </template>
                    <h4 v-if="!g.tables?.length" class="font-display font-extrabold">Historique de mes rencontres <span class="text-xs font-semibold text-forest/40">({{ g.matches.filter((m) => !m.is_bye).length }})</span></h4>
                    <div v-if="!g.tables?.length" class="relative mt-4 max-h-[26rem] space-y-3 overflow-y-auto pr-2 scrollbar-thin">
                      <span class="absolute bottom-2 left-[1.35rem] top-2 w-0.5 rounded-full bg-gradient-to-b from-lime via-forest/20 to-flame/40" aria-hidden="true" />
                      <div
                        v-for="(m, mi) in g.matches.filter((x) => !x.is_bye)"
                        :key="m.id"
                        :class="['relative flex items-stretch gap-3 pl-1 animate-pop']"
                        :style="{ animationDelay: `${mi * 90}ms` }"
                      >
                        <span :class="['z-10 grid h-9 w-9 shrink-0 place-items-center self-center rounded-full border-2 font-display text-xs font-extrabold shadow-sm transition duration-300 hover:scale-125', outcomeBadge(m).cls]">
                          {{ outcomeBadge(m).icon }}
                        </span>
                        <div :class="['group flex-1 overflow-hidden rounded-2xl border-2 p-3.5 transition duration-300 hover:-translate-y-0.5 hover:shadow-soft', outcomeCard(m)]">
                          <div class="flex flex-wrap items-center justify-between gap-2">
                            <p class="font-display font-extrabold">
                              <span class="text-forest/40 text-xs font-semibold">contre</span> {{ m.opponent?.name || (m.awaiting_opponent ? 'adversaire à déterminer' : '—') }}
                            </p>
                            <span v-if="m.score_for != null" :class="['rounded-xl px-3 py-1 font-display text-lg font-extrabold tracking-wider', m.outcome === 'win' ? 'bg-lime text-forest' : m.outcome === 'loss' ? 'bg-flame text-white' : 'bg-forest/10 text-forest']">
                              {{ m.score_for }} - {{ m.score_against }}
                            </span>
                            <StatusBadge v-else-if="m.status !== 'finished'" :status="m.status" />
                          </div>
                          <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-forest/55">
                            <span v-if="m.pool_name" class="chip bg-mint px-2 py-0.5">{{ m.pool_name }}</span>
                            <span v-if="m.phase_kind === 'knockout' && m.phase_name" class="chip bg-flame-100 px-2 py-0.5 text-flame-600">{{ m.phase_name }}</span>
                            <span v-if="m.scheduled_at" class="inline-flex items-center gap-1">
                              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                              {{ formatDateTime(m.scheduled_at) }}
                            </span>
                            <span v-else class="italic">horaire à venir</span>
                            <span v-if="m.location" class="inline-flex items-center gap-1">
                              <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Z" /><circle cx="12" cy="10" r="2.5" /></svg>
                              {{ m.location }}
                            </span>
                          </div>
                          <p v-if="m.outcome" :class="['mt-2 text-xs font-bold', m.outcome === 'win' ? 'text-forest' : m.outcome === 'loss' ? 'text-flame-600' : 'text-forest/60']">
                            {{ m.outcome === 'win' ? 'Victoire !' : m.outcome === 'loss' ? 'Défaite' : 'Match nul' }}
                          </p>
                        </div>
                      </div>
                      <p v-if="!g.matches.filter((x) => !x.is_bye).length" class="rounded-xl bg-mint p-4 text-center text-sm text-forest/50">Aucune rencontre pour le moment.</p>
                    </div>
                  </div>
                </div>
              </template>
            </div>
          </article>
        </div>

        <!-- Volets indépendants : jeu d'invisibilité (masqué tant que non lancé) et match de football -->
        <div class="mt-12 space-y-6">
          <h2 class="font-display text-2xl font-extrabold">Les autres festivités</h2>
          <InvisibilityPanel v-if="site.data?.invisibility" />
          <FootballPanel />
        </div>

        <!-- Programme global de tous les jeux -->
        <div class="mt-12">
          <div class="flex items-end justify-between">
            <h2 class="font-display text-2xl font-extrabold">Programme de toutes les compétitions</h2>
            <RouterLink to="/programme" class="btn-ghost btn-sm">Vue complète</RouterLink>
          </div>
          <div v-if="programByGame.length" class="mt-5 space-y-6">
            <div v-for="(grp, gi) in programByGame" :key="grp.slug" class="animate-pop" :style="{ animationDelay: `${gi * 100}ms` }">
              <h3 class="flex items-center gap-3 font-display text-lg font-extrabold">
                <span class="grid h-10 w-10 place-items-center rounded-xl bg-forest text-lime"><GameIcon :name="grp.icon" cls="h-5 w-5" /></span>
                {{ grp.name }}
                <span class="chip bg-mint px-2 py-0.5 text-xs">{{ grp.matches.length }} rencontre{{ grp.matches.length > 1 ? 's' : '' }}</span>
              </h3>
              <div class="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <div
                  v-for="(m, mi) in grp.matches"
                  :key="m.id"
                  :class="['card animate-pop !p-4 transition duration-300 hover:-translate-y-1 hover:shadow-soft', m.participant1_id === myId || m.participant2_id === myId ? 'border-2 border-lime ring-2 ring-lime/30' : '']"
                  :style="{ animationDelay: `${gi * 100 + mi * 60}ms` }"
                >
                  <div class="flex items-center justify-between gap-2 text-xs text-forest/50">
                    <span class="chip bg-mint px-2 py-0.5">{{ [m.pool_name, m.phase_name].filter(Boolean).join(' · ') || 'Rencontre' }}</span>
                    <span v-if="m.participant1_id === myId || m.participant2_id === myId" class="chip bg-lime px-2 py-0.5 font-bold text-forest">vous jouez</span>
                  </div>
                  <div class="mt-3 flex items-center justify-between gap-2">
                    <p class="min-w-0 flex-1 truncate text-sm font-bold" :class="{ 'text-flame': m.participant1_id === myId }">{{ m.participant1_name || 'À déterminer' }}</p>
                    <span v-if="m.score1 != null" class="shrink-0 rounded-xl bg-forest px-2.5 py-1 font-display text-sm font-extrabold text-lime">{{ m.score1 }} - {{ m.score2 }}</span>
                    <span v-else class="shrink-0 font-display text-xs font-extrabold uppercase text-forest/30">vs</span>
                    <p class="min-w-0 flex-1 truncate text-right text-sm font-bold" :class="{ 'text-flame': m.participant2_id === myId }">{{ m.participant2_name || 'À déterminer' }}</p>
                  </div>
                  <div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-forest/5 pt-2.5 text-xs text-forest/55">
                    <span v-if="m.scheduled_at" class="inline-flex items-center gap-1">
                      <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                      {{ formatDateTime(m.scheduled_at) }}
                    </span>
                    <span v-else class="italic">à programmer</span>
                    <span v-if="m.location">{{ m.location }}</span>
                    <StatusBadge :status="m.status" class="ml-auto" />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div v-else class="card mt-4 text-center text-sm text-forest/50">Le programme sera disponible après la publication des tirages.</div>
        </div>

        <!-- Zone de gestion du compte -->
        <div class="mt-12 rounded-3xl border-2 border-red-200 bg-red-50/50 p-6">
          <h2 class="font-display text-lg font-extrabold text-red-700">Gestion du compte</h2>
          <div class="mt-3 grid gap-4 md:grid-cols-2">
            <div class="rounded-2xl bg-white p-4">
              <p class="font-bold">Forfait pour toutes les compétitions</p>
              <template v-if="canForfeit">
                <p class="mt-1 text-xs text-forest/60">Choisissez la discipline pour laquelle vous déclarez forfait, ou tous les jeux. Vos rencontres restantes seront perdues, mais <strong>votre compte est conservé</strong> et vous gardez l’accès au suivi.</p>
                <div class="mt-3 flex flex-col gap-2">
                  <select v-model="forfeitChoice" class="input text-sm" :disabled="forfeitLoading || !activeGames.length">
                    <option value="" disabled>Choisir une discipline…</option>
                    <option v-for="g in activeGames" :key="g.id" :value="String(g.id)">{{ g.name }}</option>
                    <option value="all">Toutes les disciplines</option>
                  </select>
                  <button class="btn-danger btn-sm" :disabled="forfeitLoading || !forfeitChoice" @click="confirmForfeit">
                    {{ forfeitChoice === 'all' ? 'Déclarer forfait partout' : 'Déclarer forfait pour cette discipline' }}
                  </button>
                </div>
              </template>
              <template v-else>
                <p class="mt-1 text-xs text-forest/60">Le forfait ne sera disponible qu'<strong>après la date limite d'inscription</strong>. En attendant, vous pouvez simplement retirer des jeux de votre inscription ou supprimer votre compte.</p>
                <span class="chip mt-3 inline-block bg-mint px-3 py-1.5 text-xs font-bold text-forest/60">Forfait indisponible pour le moment</span>
              </template>
            </div>
            <div class="rounded-2xl bg-white p-4">
              <p class="font-bold">Supprimer mon compte</p>
              <p v-if="data.state.open" class="mt-1 text-xs text-forest/60">Met fin à votre participation et efface votre inscription. Vous pourrez vous <strong>réinscrire plus tard</strong> avec la même adresse tant que les inscriptions sont ouvertes.</p>
              <p v-else class="mt-1 text-xs text-forest/60"><strong>Impossible après la date limite d’inscription</strong> : votre participation est enregistrée. Utilisez plutôt le forfait, par discipline ou pour tous les jeux.</p>
              <button v-if="data.state.open" class="btn-danger btn-sm mt-3" :disabled="deleteLoading" @click="deleteAccount">
                {{ deleteLoading ? 'Suppression…' : 'Supprimer définitivement mon compte' }}
              </button>
              <span v-else class="chip mt-3 inline-block bg-red-50 px-3 py-1.5 text-xs font-bold text-red-600">Suppression verrouillée</span>
            </div>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import GameIcon from '../components/GameIcon.vue'
import TeamManager from '../components/TeamManager.vue'
import CodDraft from '../components/CodDraft.vue'
import InvisibilityPanel from '../components/InvisibilityPanel.vue'
import FootballPanel from '../components/FootballPanel.vue'
import GameTree from '../components/GameTree.vue'
import AnimatedNumber from '../components/AnimatedNumber.vue'
import StatusBadge from '../components/StatusBadge.vue'
import PasswordInput from '../components/PasswordInput.vue'
import { api } from '../api'
import { participantAuth, site, toast , uiConfirm } from '../store'

// changement de mot de passe obligatoire après connexion avec un mot de passe temporaire
const fp = ref({ current: '', next: '', confirm: '', loading: false, error: '' })

async function submitForcedPassword() {
  fp.value.error = ''
  if (fp.value.next.length < 8) { fp.value.error = 'Le nouveau mot de passe doit contenir au moins 8 caractères.'; return }
  if (fp.value.next !== fp.value.confirm) { fp.value.error = 'La confirmation ne correspond pas au nouveau mot de passe.'; return }
  if (fp.value.next === fp.value.current) { fp.value.error = 'Choisissez un mot de passe différent du mot de passe temporaire.'; return }
  fp.value.loading = true
  try {
    await api.put('/registration/password', { current: fp.value.current, next: fp.value.next }, { token: participantAuth.token })
    data.value.mustChangePassword = false
    toast('Nouveau mot de passe enregistré — bienvenue dans votre espace !')
  } catch (err) {
    fp.value.error = err.message
  } finally {
    fp.value.loading = false
  }
}
import { formatDate, formatDateTime } from '../utils'

const deadlineLabel = computed(() => {
  const v = site.data?.registration?.deadline || site.data?.settings?.registration_deadline
  return v ? formatDate(v, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '14 décembre 2026'
})
const startLabel = computed(() => {
  const v = site.data?.settings?.competition_start
  return v ? formatDate(v, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'jeudi 17 décembre 2026'
})

const router = useRouter()
const data = ref(null)
const program = ref([])
const loading = ref(true)
const myId = ref(null)
const treeOpen = ref(new Set())
function toggleTree(id) {
  const next = new Set(treeOpen.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  treeOpen.value = next
}

const SITUATIONS = {
  unpublished: { label: 'Tirage en préparation', cls: 'bg-mint text-forest/60' },
  waiting: { label: 'En attente des rencontres', cls: 'bg-mint text-forest/60' },
  pool: { label: 'Phase de poules', cls: 'bg-lime-100 text-forest' },
  in_progress: { label: 'En compétition', cls: 'bg-lime-100 text-forest' },
  knockout: { label: 'Phase finale', cls: 'bg-lime text-forest' },
  finalist: { label: 'Finaliste !', cls: 'bg-flame text-white' },
  champion: { label: 'Champion !', cls: 'bg-flame text-white animate-pulse' },
  eliminated: { label: 'Éliminé', cls: 'bg-red-50 text-red-600' },
  finished: { label: 'Compétition terminée', cls: 'bg-forest text-lime' },
  forfeited: { label: 'Forfait', cls: 'bg-red-600 text-white' },
  ejected: { label: 'Non retenu', cls: 'bg-flame text-white' }
}
const situationOf = (g) => SITUATIONS[g.situation] || SITUATIONS.waiting

const outcomeBadge = (m) => {
  if (m.outcome === 'win') return { icon: 'V', cls: 'border-lime bg-lime text-forest' }
  if (m.outcome === 'loss') return { icon: 'D', cls: 'border-flame bg-flame text-white' }
  if (m.outcome === 'draw') return { icon: 'N', cls: 'border-forest/20 bg-forest/10 text-forest' }
  if (m.status === 'live') return { icon: '●', cls: 'border-flame bg-white text-flame animate-pulse' }
  return { icon: '·', cls: 'border-forest/15 bg-white text-forest/40' }
}
const outcomeCard = (m) => (
  m.outcome === 'win' ? 'border-lime/60 bg-gradient-to-br from-lime/20 to-white'
    : m.outcome === 'loss' ? 'border-flame/25 bg-gradient-to-br from-flame-100/70 to-white'
    : m.outcome === 'draw' ? 'border-forest/10 bg-mint'
    : m.status === 'live' ? 'border-flame/40 bg-white'
    : 'border-forest/10 bg-white'
)

const statCards = computed(() => [
  { label: 'Disciplines', value: data.value?.stats.games || 0, color: 'text-forest' },
  { label: 'Victoires', value: data.value?.stats.won || 0, color: 'text-forest' },
  { label: 'Nuls', value: data.value?.stats.drawn || 0, color: 'text-forest/60' },
  { label: 'Défaites', value: data.value?.stats.lost || 0, color: 'text-flame' },
  { label: 'À venir', value: data.value?.stats.upcoming || 0, color: 'text-forest' }
])

const nextMatch = computed(() => {
  if (!data.value) return null
  const matches = data.value.games
    .map((g) => (g.next_match ? { ...g.next_match, game_name: g.name, game_icon: g.icon } : null))
    .filter(Boolean)
  const tables = data.value.games
    .map((g) => (g.next_table ? { ...g.next_table, game_name: g.name, game_icon: g.icon, is_table: true } : null))
    .filter(Boolean)
  const all = [...matches, ...tables].sort((a, b) => new Date(a.scheduled_at || '9999') - new Date(b.scheduled_at || '9999'))
  return all[0] || null
})

const programByGame = computed(() => {
  const groups = new Map()
  for (const m of program.value) {
    if (!groups.has(m.game_slug)) groups.set(m.game_slug, { slug: m.game_slug, name: m.game_name, icon: m.game_icon, matches: [] })
    groups.get(m.game_slug).matches.push(m)
  }
  return [...groups.values()]
})

async function load() {
  loading.value = true
  try {
    data.value = await api.get('/registration/dashboard', { token: participantAuth.token })
    myId.value = data.value.participant.id
    const sched = await api.get('/schedule').catch(() => ({ matches: [] }))
    program.value = sched.matches || []
  } catch (err) {
    if (err.status === 401) {
      participantAuth.clear()
      router.replace({ name: 'participant-login', query: { redirect: '/espace' } })
      return
    }
  } finally {
    loading.value = false
  }
}

function logout() {
  participantAuth.clear()
  router.replace('/')
}

// Forfaits
const forfeitLoading = ref(false)
const forfeitChoice = ref('')
const canForfeit = computed(() => data.value && data.value.state && !data.value.state.open)
const activeGames = computed(() => (data.value?.games || []).filter((g) => !g.forfeited))

async function confirmForfeit() {
  if (forfeitChoice.value === 'all') return forfeitAll()
  const g = activeGames.value.find((x) => String(x.id) === forfeitChoice.value)
  if (g) return forfeit(g)
}

async function forfeitAll() {
  if (!(await uiConfirm({ title: 'Forfait pour toutes les disciplines ?', message: 'Toutes vos rencontres restantes seront perdues.\n\nVotre compte reste actif et vous conservez l’accès au suivi des compétitions.', confirmLabel: 'Déclarer forfait partout', danger: true }))) return
  forfeitLoading.value = true
  try {
    await api.post('/registration/forfeit', {}, { token: participantAuth.token })
    forfeitChoice.value = ''
    toast('Forfait déclaré pour toutes les disciplines')
    await load()
  } catch (err) { toast(err.message, 'error') } finally { forfeitLoading.value = false }
}

async function forfeit(g) {
  if (!(await uiConfirm({ title: `Forfait pour ${g.name} ?`, message: `Vos rencontres restantes seront perdues, mais votre compte et vos autres disciplines ne sont pas affectés.${g.draw_started ? '\n\nAttention : le tirage a eu lieu, ce forfait est définitif.' : ''}`, confirmLabel: 'Déclarer forfait', danger: true }))) return
  forfeitLoading.value = true
  try {
    await api.post('/registration/forfeit', { gameId: g.id }, { token: participantAuth.token })
    toast(`Forfait déclaré pour ${g.name}`)
    await load()
  } catch (err) { toast(err.message, 'error') } finally { forfeitLoading.value = false }
}

async function cancelForfeit(g) {
  forfeitLoading.value = true
  try {
    await api.post('/registration/forfeit/cancel', { gameId: g.id }, { token: participantAuth.token })
    toast(`Forfait annulé pour ${g.name}`)
    await load()
  } catch (err) { toast(err.message, 'error') } finally { forfeitLoading.value = false }
}

// Suppression du compte
const deleteLoading = ref(false)
async function deleteAccount() {
  if (!(await uiConfirm({ title: 'Supprimer votre compte ?', message: 'Cela met fin à votre participation à toutes les compétitions.\n\nVous pourrez vous réinscrire plus tard avec la même adresse e-mail tant que les inscriptions sont ouvertes.', confirmLabel: 'Supprimer mon compte', danger: true }))) return
  if (!(await uiConfirm({ title: 'Dernière confirmation', message: 'Cette action est immédiate et définitive. Vraiment supprimer ?', confirmLabel: 'Oui, supprimer', danger: true }))) return
  deleteLoading.value = true
  try {
    await api.del('/registration/me', { token: participantAuth.token })
    participantAuth.clear()
    toast('Votre compte a été supprimé', 'info')
    router.replace('/')
  } catch (err) {
    toast(err.message, 'error')
    deleteLoading.value = false
  }
}

onMounted(load)
</script>
