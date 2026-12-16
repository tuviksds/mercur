import type { ProductAttributeDTO } from "@mercurjs/types"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test, vi } from "vitest"

import { PermissionsProvider } from "../../permissions/permissions-provider"
import type { ActionGroup } from "../common/action-menu"
import { AttributeGroup } from "./attribute-group"

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

// При серверном рендеринге содержимое закрытого меню недоступно.
vi.mock("../common/action-menu", () => ({
  ActionMenu: ({ groups }: { groups: ActionGroup[] }) =>
    groups.flatMap(({ actions }) => actions.map(({ label }) => label)).join(" "),
}))

test.each([
  { right: "view", loading: false, scoped: false, canDelete: true },
  { right: "view", loading: false, scoped: true, canDelete: false },
  { right: "edit", loading: false, scoped: false, canDelete: true },
  { right: "edit", loading: false, scoped: true, canDelete: true },
  { right: "edit", loading: true, scoped: true, canDelete: false },
] as const)("удаление характеристики при праве $right, загрузке $loading и is_scoped=$scoped", ({
  right, loading, scoped, canDelete,
}) => {
  const attribute = {
    id: "attr_1", name: "Color", type: "single_select", is_required: false, is_scoped: scoped,
  } as ProductAttributeDTO & { is_scoped: boolean }
  const html = renderToStaticMarkup(
    <PermissionsProvider permissions={{ products: "edit", product_attributes: right }} isLoading={loading}>
      <AttributeGroup
        icon={null}
        title="Attributes"
        description=""
        attributes={[attribute]}
        getEditHref={(item) => item.id}
        onDelete={async () => {}}
      />
    </PermissionsProvider>,
  )
  expect(html).toContain("actions.edit")
  expect(html.includes("actions.delete")).toBe(canDelete)
})
