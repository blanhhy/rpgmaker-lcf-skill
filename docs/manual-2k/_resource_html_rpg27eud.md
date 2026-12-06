# Terrain

[Database] → [Terrain]

[图:bm104.gif]

 

1.Name

- The name of the terrain.

 

2.Damage

- When an actor moves onto a map tile with this terrain setting, the actor's HP will decrease.

- Specify the amount within a range of -10 to 10. The default is 0. If set to a positive value, the terrain can represent a poisonous swamp or similar terrain that causes the actor to lose energy. If set to a negative value, the actor's HP will be recovered.

 

3.Encounter Rate

- This is a modifier value to change the rate of encounter with enemy characters. Specify the encounter rate modifier as 0 to 500% of the [Encounter Rate] set for the map.

- By default this value is 100%, and if set to a larger value, you can represent a terrain with more enemies than usual.

 

4.Battle Background Graphic

- This is the background image that will be displayed in battle when an enemy character is encountered on the tile.

- From the [Battle Background Graphic] window that can be opened by clicking the [Set] button, specify the image file or scenery to use.

- This graphic will be used if the encounter map's [Battle Background] setting is set to [Terrain Based].

 

5.Vehicle Passage Settings

Settings for the passage of boats, ships, and airships over the tile. The checked options are enabled.

Even if [Airships can land] is enabled for the terrain, if passage is blocked for the tile, airships will not be able to land on that tile.

 

6. Character Display

Specify the method for displaying movable graphics (actors, events) on the tile.

By enabling transparency, the visual effect of a character moving through shallow water or forests can be achieved.
