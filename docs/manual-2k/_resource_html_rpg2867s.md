# Move Picture

[Move Picture]

 

Function

- Changes the position, scale, translucency and image properties of a displayed picture.

 

Settings

[图:bm201.gif]

- Under [Number], enter the ID number of the picture to edit within a range of 1~1000.

 

- Under [Display Position], specify the location of the center of the picture using one of the following methods.

oConstant: Uses a specific location as the center of the image. Specify the horizontal coordinate (-640~960) under [X], and specify the vertical coordinate (-480~720) under [Y].

oVariable: Uses the values stored in variables for the center coordinates. The variables to be used can be specified by clicking the [...] button to open the [Variables] window, from which the number of the variable can be chosen.

 

- Under [Zoom], specify the scale of the picture within the range of 0~2000%. If set to 100%, the picture will be shown at its original size.

- Under [Transparency], specify the translucency of the picture within the range of 0~100%. The higher the value, the more visible objects in the background will be, and at 100%, the picture will become invisible.

- Under [Picture Settings], change the tint of the picture. When the [...] button is clicked, the [Picture Settings] window will open for specification. The settings are the same as [Picture Settings] under the [Show Picture] command.

- Under [Time], enter the duration of time required to change the picture display in units of 0.1 seconds. The range is 0~1000.

- If [Wait for Completion] is enabled under [Option], the player will not be able to move until processing of this command is complete.
