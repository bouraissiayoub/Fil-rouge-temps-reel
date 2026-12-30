# Ce qu'un utilisateur malveillant peut faire avec la v2

| Ce qu'il peut faire | Comment | Coût pour les autres |
|---|---|---|
| Se faire passer pour quelqu'un | `auth.author` est libre | messages attribués à une autre personne ; il n'apparaît qu'une fois avec elle dans les présents |
| Entrer dans n'importe quel salon | `room.join`, aucun contrôle d'accès | tout est lisible, historique compris |
| Inonder un salon | `message.send` en boucle, aucune limite de débit | salon illisible, les 50 messages d'historique sont chassés |
| Ouvrir des milliers de connexions | aucune limite | mémoire et processeur du serveur saturés |
| Simuler une saisie permanente | `typing.start` en boucle (la limite de 2 s est côté client) | trafic inutile, indicateur trompeur |
| Forcer des diffusions de présence | `room.join` et `room.leave` en boucle | chaque fois, la liste complète est envoyée au salon |
| Se connecter depuis un autre site ou un script | aucun contrôle d'origine | n'importe quel client peut participer |
| Envoyer du HTML | texte d'un message ou nom | sans effet : Vue échappe l'affichage (`{{ }}`) |

Données gardées en mémoire : 50 messages par salon (2 000 caractères chacun au plus), la liste des connexions et leurs noms. Tout est perdu au redémarrage.
