<script setup>
import { computed, ref } from 'vue';
import { useSocket } from './useSocket.js';

const {
  author, connected, current, joined, allowed, rooms, error, announcements,
  signIn, show, leave, sendMessage, typing, editNote, resolveNote,
} = useSocket();

const name = ref('');
const password = ref('');
const text = ref('');
const sending = ref(false);
let draft = {}; // un renvoi du même texte garde le même identifiant
const room = computed(() => rooms[current.value]);

async function login() {
  await signIn(name.value, password.value);
  password.value = '';
}

async function submit() {
  if (sending.value) return;
  sending.value = true;
  const sent = text.value;
  // le texte n'est effacé que si le serveur l'a accepté
  if (draft.text !== sent || draft.room !== current.value) {
    draft = { room: current.value, text: sent, clientId: crypto.randomUUID() };
  }
  if (await sendMessage(draft.room, sent, draft.clientId)) {
    draft = {};
    if (text.value === sent) text.value = '';
  }
  sending.value = false;
}
</script>

<template>
  <h1>Salon</h1>
  <p>Connexion : {{ connected ? 'connecté' : 'déconnecté' }}<span v-if="author"> ({{ author }})</span></p>
  <p v-if="error" role="alert">{{ error }}</p>

  <form v-if="!author" @submit.prevent="login">
    <label>Votre nom <input v-model="name" autocomplete="username" /></label>
    <label>Mot de passe <input v-model="password" type="password" autocomplete="current-password" /></label>
    <button type="submit">Entrer</button>
  </form>

  <template v-else>
    <nav aria-label="Salons">
      <button
        v-for="r in allowed"
        :key="r"
        :aria-current="r === current ? 'true' : undefined"
        @click="show(r)"
      >
        {{ r }}<span v-if="joined.includes(r)"> ✓</span>
      </button>
    </nav>

    <section v-if="room">
      <h2>{{ current }}</h2>
      <button @click="leave(current)">Quitter ce salon</button>
      <p>Présents : {{ room.users.join(', ') }}</p>
      <ul>
        <li v-for="m in room.messages" :key="m.id">{{ m.author }} : {{ m.text }}</li>
      </ul>
      <p class="typing">
        <span v-if="room.typing.length">{{ room.typing.join(', ') }} en train d’écrire…</span>
      </p>
      <form @submit.prevent="submit">
        <label>
          Votre message
          <input v-model="text" @input="typing(current, text !== '')" />
        </label>
        <button type="submit" :disabled="sending">{{ sending ? 'Envoi…' : 'Envoyer' }}</button>
      </form>

      <label class="note">
        Note partagée du salon
        <textarea
          :value="room.note.draft"
          maxlength="4000"
          rows="5"
          @input="editNote(current, $event.target.value)"
        ></textarea>
      </label>
      <p>{{ room.note.draft === room.note.saved ? 'Note enregistrée' : 'Note non enregistrée' }}</p>
      <div v-if="room.note.conflict" role="alert">
        <p>{{ room.note.conflict.author || 'Le serveur' }} a une autre version :</p>
        <pre>{{ room.note.conflict.text }}</pre>
        <button @click="resolveNote(current, true)">Garder la mienne</button>
        <button @click="resolveNote(current, false)">Prendre l’autre</button>
      </div>
    </section>
    <p v-else>Choisissez un salon.</p>
  </template>

  <!-- présente dès le chargement, sinon les annonces ne sont pas lues -->
  <div class="sr-only" role="log" aria-label="Annonces">
    <p v-for="a in announcements" :key="a.id">{{ a.text }}</p>
  </div>
</template>

<style scoped>
[aria-current] {
  font-weight: bold;
  text-decoration: underline;
}

.note textarea {
  display: block;
  width: 100%;
  max-width: 30em;
  margin: 0 auto;
}

.typing {
  min-height: 1.5em;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
