// Comptes de démonstration : seuls les condensats (scrypt) sont enregistrés.
export const users = new Map([
  ['alice', { roles: ['staff'], salt: '4bd20e435bf7240c9b73fe86b691cf63', hash: '602f86a901ca70eec29d99a542847dd9b59a7299e3eb219d39a23ba752a392fb' }],
  ['bob', { roles: [], salt: 'f3fd20b495f9c2b63e5c142df128e015', hash: '6f2a5dddf864e613506bc51fde90686fd3a491038a97fc945a99f0472e6a04a2' }],
  ['carol', { roles: [], salt: '37baeb34c1a95023fd800c65ff95689f', hash: '9427d12b9537a70458f056ee9a359a8176ef6856a36eb848c1d65c5827696e92' }],
]);
