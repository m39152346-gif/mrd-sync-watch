import type { RoomParticipant } from "./room-access";

/** Presence is calculated by the database, never the viewer's phone clock. */
export function onlineViewers(participants: RoomParticipant[]): RoomParticipant[] {
  return participants.filter((participant) => participant.online);
}
