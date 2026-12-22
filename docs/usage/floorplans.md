# Floorplans

The **Network Graph** tab can show your mesh on a picture of your floorplan: switch it to **Floorplan**, add a map, give it a picture from the **Background** menu and place your nodes on it.

![Example floorplan picture](../_images/floorplan_example.png)

## Exporting and importing maps

Maps can be saved to a file and added to another install, or kept as a copy of a single map. To save everything at once, use the [store backup](/usage/setup?id=backup) instead.

> [!WARNING]
> The file contains the pictures of your floorplan, your network's home ID and the names, locations and models of your nodes. It has no security keys, but think twice before sharing it.

### Export

In the **Map** menu, choose:

- **Export current map…** to save the map you are looking at
- **Export selected maps…** to tick the maps to save. Shown when there are two or more maps

The maps are saved to one JSON file, with their pictures and node positions. A file can be up to 55 MB and 50 maps: if an export would be larger, export fewer maps at a time. Export once Z-Wave is running, so the file can describe your nodes.

### Import

1. Choose **Import…** in the **Map** menu, or **Import** when there are no maps yet, and pick the file.
2. Check which node here each device in the file is. Each proposal shows how sure it is:
   - **Certain**: the same node on the same network, or the controller
   - **Likely**: a node with the same name and model
   - **Possible**: a node with the same model and location, or only the same name
3. Change any match that's wrong, or set it to **Don't import** to leave that device out. Devices without a clear match start that way.
4. Choose **Import**.

Importing only adds maps, it never changes the ones you have. If a name is already taken, the new map gets "(imported)" after its name.

Devices that were left out are listed when the import is done. Use **Save list** to keep that list, so you can place them by hand later.
