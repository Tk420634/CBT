/obj/item/path_blocker
	name = "path blocking atom"
	icon = 'icons/mob/landmarks.dmi'
	anchored = TRUE
	icon_state = "x"
	density = TRUE
	invisibility = INVISIBILITY_ABSTRACT



/obj/directional_blocker
	name = "directionally blocking atom"
	icon = 'icons/mob/landmarks.dmi'
	anchored = TRUE
	icon_state = "x"
	density = TRUE
	invisibility = INVISIBILITY_ABSTRACT
	var/block_entry = TRUE
	var/block_exit = TRUE
	flags_1 = ON_BORDER_1
	pass_flags_self = LETPASSTHROW

/obj/directional_blocker/west
	name = "WEST directionally blocking atom"
	icon_state = "west_blocker"
	dir = WEST

/obj/directional_blocker/east
	name = "EAST directionally blocking atom"
	icon_state = "east_blocker"
	dir = EAST

/obj/directional_blocker/north
	name = "NORTH directionally blocking atom"
	icon_state = "north_blocker"
	dir = NORTH

/obj/directional_blocker/south
	name = "SOUTH directionally blocking atom"
	icon_state = "south_blocker"
	dir = SOUTH


/obj/directional_blocker/Initialize()
	. = ..()
	var/static/list/loc_connections = list(
		COMSIG_ATOM_EXIT = PROC_REF(on_exit),
	)
	AddElement(/datum/element/connect_loc, loc_connections)

/obj/directional_blocker/CanPass(atom/movable/mover, border_dir)
	. = ..()
	if(border_dir & dir)
		return . || mover.throwing || mover.movement_type & (FLYING | FLOATING)
	return TRUE

/obj/directional_blocker/proc/on_exit(datum/source, atom/movable/leaving, direction)
	SIGNAL_HANDLER

	if(leaving == src)
		return // Let's not block ourselves.

	if(!(direction & dir))
		return

	if (!density)
		return

	if (leaving.throwing)
		return

	if (leaving.movement_type & (FLYING | FLOATING))
		return

	if (leaving.move_force >= MOVE_FORCE_EXTREMELY_STRONG)
		return

	leaving.Bump(src)
	return COMPONENT_ATOM_BLOCK_EXIT
