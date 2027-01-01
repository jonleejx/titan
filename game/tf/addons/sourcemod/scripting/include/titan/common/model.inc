// Player models of ours: can a model move by itself, and which files does a
// client need for it (titan-cosmetics' skins, titan-missions' Civilian). And of
// any model: the m_flModelScale at which players see it in a given size.
#if defined _titan_common_model_included
 #endinput
#endif
#define _titan_common_model_included

#include <sdktools>
#include <titan/onebone>

// studiohdr_t of a .mdl file: where its flags, its bone count and its two animation counts are.
#define TITAN_MDL_FLAGS 152
#define TITAN_MDL_BONES 156
#define TITAN_MDL_SEQUENCES 188
#define TITAN_MDL_INCLUDES 336
#define TITAN_MDL_STATIC_PROP 0x10 // one of the flags: compiled with $staticprop

/**
 * False for a model with no animations of its own and no $includemodel: as a
 * player's custom model it stands in a T-pose and slides (titantf/titan#1591,
 * #834). Such a model may only be merged onto another model's bones. A
 * compiled model always has a sequence or two (its bind pose, its ragdoll). A
 * file that cannot be read is not judged.
 */
stock bool Titan_ModelAnimates(const char[] model)
{
	File file = OpenFile(model, "rb", true);
	if (file == null)
	{
		return true;
	}
	int sequences = 0, includes = 0;
	bool read = file.Seek(TITAN_MDL_SEQUENCES, SEEK_SET) && file.ReadInt32(sequences)
		&& file.Seek(TITAN_MDL_INCLUDES, SEEK_SET) && file.ReadInt32(includes);
	delete file;
	return !read || includes > 0 || sequences > 2;
}

/** True for a model that players see at the square of its scale (titan/onebone.inc). A file that cannot be read is none. */
stock bool Titan_ModelOneBone(const char[] model)
{
	File file = OpenFile(model, "rb", true);
	if (file == null)
	{
		return false;
	}
	int flags = 0, bones = 0;
	bool read = file.Seek(TITAN_MDL_FLAGS, SEEK_SET) && file.ReadInt32(flags)
		&& file.Seek(TITAN_MDL_BONES, SEEK_SET) && file.ReadInt32(bones);
	delete file;
	return read && bones == 1 && !(flags & TITAN_MDL_STATIC_PROP);
}

/** The m_flModelScale at which players see `model` at `size` times its own size. It reads the model's file, so not every frame. */
stock float Titan_ModelScale(const char[] model, float size)
{
	return size != 1.0 && Titan_ModelOneBone(model) ? OneBone_Scale(size) : size;
}

/**
 * At map start: the .mdl and the files next to it into the downloads table. Not .dx80.vtx and
 * .sw.vtx, the meshes for DirectX 8 and older: TF2 ships its own models with .dx90.vtx only, so
 * no player's game reads them, and each one is a download of its own (titantf/titan#1690).
 */
stock void Titan_AddModelDownloads(const char[] model)
{
	static const char parts[][] = { ".mdl", ".vvd", ".phy", ".dx90.vtx" };
	char base[PLATFORM_MAX_PATH], file[PLATFORM_MAX_PATH];
	strcopy(base, sizeof(base), model);
	int dot = FindCharInString(base, '.', true);
	if (dot != -1)
	{
		base[dot] = '\0';
	}
	for (int i = 0; i < sizeof(parts); i++)
	{
		FormatEx(file, sizeof(file), "%s%s", base, parts[i]);
		if (FileExists(file, true))
		{
			AddFileToDownloadsTable(file);
		}
	}
}

/** At map start: every file in `folder`, two folders deep, into the downloads table. */
stock void Titan_AddFolderDownloads(const char[] folder, int depth = 2)
{
	DirectoryListing dir = OpenDirectory(folder, true);
	if (dir == null)
	{
		return;
	}
	char name[PLATFORM_MAX_PATH], path[PLATFORM_MAX_PATH];
	FileType type;
	while (dir.GetNext(name, sizeof(name), type))
	{
		if (name[0] == '.')
		{
			continue;
		}
		FormatEx(path, sizeof(path), "%s/%s", folder, name);
		if (type == FileType_Directory && depth > 0)
		{
			Titan_AddFolderDownloads(path, depth - 1);
		}
		else if (type == FileType_File)
		{
			AddFileToDownloadsTable(path);
		}
	}
	delete dir;
}
